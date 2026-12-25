"""Run the karaoke separator's transformer through OpenVINO on Intel CPUs."""

import hashlib
import os
import shutil
import tempfile
import time
from importlib.metadata import version
from pathlib import Path

import soundfile as sf
import torch
from einops import pack, rearrange, unpack

from whisper_compat import progress

# convert_model and NNCF report usage statistics unless told not to.
os.environ.setdefault("OPENVINO_TELEMETRY_OPTOUT", "1")

# Set after a failure, so later songs in this process go straight to PyTorch.
_failed = False


class OpenVINOError(RuntimeError):
    """Inference failed in the OpenVINO graph: reload the model and separate again."""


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

    def __init__(self, compiled, attempts: Path):
        super().__init__()
        self.compiled = compiled
        self.attempts = attempts
        # The model and the separator read their dtype and device off a parameter.
        self.probe = torch.nn.Parameter(torch.empty(0), requires_grad=False)

    def forward(self, x):
        global _failed
        try:
            mask = self.compiled(x.contiguous().numpy())[0]
            self.attempts.unlink(missing_ok=True)  # a chunk went through, so it works here
        except Exception as e:
            _failed = True
            raise OpenVINOError(str(e)) from e
        return torch.from_numpy(mask)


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

    # A broken backend gives NaN or noise, which would otherwise be saved as stems.
    output = torch.from_numpy(ov.Core().compile_model(graph, "CPU")(seen["x"].numpy())[0])
    error = torch.linalg.vector_norm(output - seen["mask"]) / torch.linalg.vector_norm(seen["mask"])
    if not error < 0.2:  # written this way so that NaN fails too
        raise RuntimeError(f"the converted model's output is off by {float(error):.0%}")

    ov.save_model(graph, path, compress_to_fp16=False)


def _count_attempt(cache: str) -> Path:
    """Record an attempt on disk, and give up after two that never separated a chunk.

    A crash (out of memory, say) cannot be caught, so it would otherwise repeat on every song.
    Records expire, because cancelling an analysis kills the process too.
    """
    attempts = Path(f"{cache}.attempts")
    recent = attempts.exists() and time.time() - attempts.stat().st_mtime < 7 * 24 * 3600
    tries = int(attempts.read_text() or 0) if recent else 0
    if tries >= 2:
        raise RuntimeError(f"it failed twice; retrying in a week, or delete {attempts} now")
    attempts.parent.mkdir(parents=True, exist_ok=True)
    attempts.write_text(str(tries + 1))
    return attempts


def _build(model, samples: int, cache: str) -> None:
    parent = os.path.dirname(cache)
    for entry in os.scandir(parent):  # graphs from older versions
        if entry.is_dir():
            shutil.rmtree(entry.path, ignore_errors=True)

    progress(16, "Optimizing the separation model for this CPU (first time only)...")
    # Rename into place, so a cancelled analysis leaves no half-written model.
    with tempfile.TemporaryDirectory(dir=parent) as tmp:
        _convert(model, samples, os.path.join(tmp, "model.xml"))
        os.replace(tmp, cache)


def accelerate(separator, model_name: str, models_dir: str, audio_path: str) -> None:
    """Swap the loaded karaoke model's layers for an int8 OpenVINO graph.

    Does nothing off Intel CPUs or without OpenVINO, and keeps PyTorch if setup fails.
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
            or torch.backends.cpu.get_cpu_capability() not in ("AVX2", "AVX512")
            # The graph has a fixed chunk length; audio-separator shortens it under 10 s.
            or sf.info(audio_path).duration < 10
        ):
            return

        config = instance.model_data_cfgdict
        hop = getattr(config.model, "stft_hop_length", None) or config.audio.hop_length
        samples = hop * (config.inference.dim_t - 1)
        model = instance.model_run

        # Anything that changes the graph gets a new folder: libraries and this file.
        key = f"{model_name} {samples} " + " ".join(map(version, ("openvino", "nncf", "audio-separator")))
        digest = hashlib.blake2b(key.encode() + Path(__file__).read_bytes(), digest_size=8).hexdigest()
        cache = os.path.join(models_dir, "openvino", digest)
        attempts = _count_attempt(cache)
        if not os.path.isdir(cache):
            _build(model, samples, cache)

        try:
            compiled = core.compile_model(os.path.join(cache, "model.xml"), "CPU")
        except Exception:
            shutil.rmtree(cache, ignore_errors=True)  # rebuild a damaged model next time
            raise
    except Exception as e:
        _failed = True
        print(f"[nightingale:LOG] OpenVINO setup failed, using PyTorch: {e}", flush=True)
        return

    model.band_split = _Compiled(compiled, attempts)
    model.layers = torch.nn.ModuleList()
    model.mask_estimators = torch.nn.ModuleList([torch.nn.Identity()])
    print("[nightingale:LOG] Separating with OpenVINO (int8, CPU)", flush=True)
