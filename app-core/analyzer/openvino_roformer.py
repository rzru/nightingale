"""Run the karaoke separator's transformer through OpenVINO on Intel CPUs."""

import os
import shutil
import tempfile

import soundfile as sf
import torch
from einops import pack, rearrange, unpack

from whisper_compat import progress

# convert_model and NNCF report usage statistics unless told not to.
os.environ.setdefault("OPENVINO_TELEMETRY_OPTOUT", "1")

# A conversion that failed once would cost minutes again on every queued song.
_failed = False


class _Core(torch.nn.Module):
    """MelBandRoformer between STFT and iSTFT: real tensors in, mask out."""

    def __init__(self, model):
        super().__init__()
        self.band_split = model.band_split
        self.layers = model.layers
        self.mask_estimator = model.mask_estimators[0]

    def forward(self, x):
        x = self.band_split(x)
        for time_transformer, freq_transformer in self.layers:
            x = rearrange(x, "b t f d -> b f t d")
            x, shape = pack([x], "* t d")
            (x,) = unpack(time_transformer(x), shape, "* t d")
            x = rearrange(x, "b f t d -> b t f d")
            x, shape = pack([x], "* f d")
            (x,) = unpack(freq_transformer(x), shape, "* f d")
        return self.mask_estimator(x)


class _Compiled(torch.nn.Module):
    """Stands in for `band_split` and returns the mask the whole core produces."""

    def __init__(self, compiled):
        super().__init__()
        self.compiled = compiled
        # The model and the separator read their dtype and device off a parameter.
        self.probe = torch.nn.Parameter(torch.empty(0), requires_grad=False)

    def forward(self, x):
        return torch.from_numpy(self.compiled(x.contiguous().numpy())[0])


def _convert(model, samples: int, path: str) -> None:
    import nncf
    import openvino as ov

    seen = {}
    hooks = [
        model.band_split.register_forward_pre_hook(lambda _, args: seen.update(x=args[0])),
        model.mask_estimators[0].register_forward_hook(lambda _, __, out: seen.update(mask=out)),
    ]
    core = _Core(model).eval()
    with torch.no_grad():
        model(torch.randn(1, 2, samples) * 0.1)
        for hook in hooks:
            hook.remove()
        # `_Core` repeats the model's own layer loop, so check they still agree.
        # This also fills the rotary embedding cache, which tracing needs.
        if not torch.allclose(core(seen["x"]), seen["mask"], atol=1e-4):
            raise RuntimeError("the model's layers no longer match this conversion")
        graph = ov.convert_model(core, example_input=seen["x"], input=[list(seen["x"].shape)])

    graph = nncf.compress_weights(graph, mode=nncf.CompressWeightsMode.INT8_ASYM)
    ov.save_model(graph, path, compress_to_fp16=False)


def accelerate(separator, model_name: str, models_dir: str, audio_path: str) -> None:
    """Swap the loaded karaoke model's layers for an int8 OpenVINO graph.

    Does nothing off Intel CPUs or without OpenVINO, and keeps PyTorch on any failure.
    """
    global _failed
    try:
        import openvino as ov
    except (ImportError, OSError):
        return  # only CPU installs on x86_64 get it

    try:
        instance = separator.model_instance
        core = ov.Core()
        if (
            _failed
            or instance.torch_device.type != "cpu"
            or "Intel" not in core.get_property("CPU", "FULL_DEVICE_NAME")
        ):
            return

        config = instance.model_data_cfgdict
        hop = getattr(config.model, "stft_hop_length", None) or config.audio.hop_length
        samples = hop * (config.inference.dim_t - 1)
        # The graph has a fixed length, and only shorter audio makes a shorter chunk.
        if sf.info(audio_path).duration * config.audio.sample_rate < samples:
            return

        model = instance.model_run
        parent = os.path.join(models_dir, "openvino")
        cache = os.path.join(parent, f"{os.path.splitext(model_name)[0]}-{samples}-int8")
        if not os.path.isdir(cache):
            progress(16, "Optimizing the separation model for this CPU (first time only)...")
            os.makedirs(parent, exist_ok=True)
            # Rename into place, so a cancelled analysis leaves no half-written model.
            with tempfile.TemporaryDirectory(dir=parent) as tmp:
                _convert(model, samples, os.path.join(tmp, "model.xml"))
                os.replace(tmp, cache)

        try:
            compiled = core.compile_model(os.path.join(cache, "model.xml"), "CPU")
        except Exception:
            shutil.rmtree(cache, ignore_errors=True)  # rebuild a damaged model next time
            raise
    except Exception as e:
        _failed = True
        print(f"[nightingale:LOG] OpenVINO setup failed, using PyTorch: {e}", flush=True)
        return

    model.band_split = _Compiled(compiled)
    model.layers = torch.nn.ModuleList()
    model.mask_estimators = torch.nn.ModuleList([torch.nn.Identity()])
    print("[nightingale:LOG] Separating with OpenVINO (int8, CPU)", flush=True)
