"""Run Demucs' network through OpenVINO on a discrete Intel GPU."""

import os
import shutil
import tempfile

import numpy as np
import torch


class _Core(torch.nn.Module):
    """HTDemucs without its STFT and iSTFT, whose complex numbers OpenVINO can't convert.

    Takes the waveform and its spectrogram, returns the frequency and time branches.
    """

    def __init__(self, model):
        super().__init__()
        self.model = model

    def forward(self, mix, magnitude):
        model = self.model
        freq = []

        def capture(z, _length):
            freq.append(z)
            return z.new_zeros(())

        model._spec = lambda _mix: magnitude
        model._magnitude = lambda z: z
        model._mask = lambda _z, m: m
        model._ispec = capture
        try:
            time = model(mix)
        finally:
            for name in ("_spec", "_magnitude", "_mask", "_ispec"):
                delattr(model, name)
        return freq[0], time


def _discrete_intel_gpu(core) -> str | None:
    import openvino.properties.device as props

    for device in core.available_devices:
        if (
            device.startswith("GPU")
            and core.get_property(device, props.type) == props.Type.DISCRETE
            and "intel" in core.get_property(device, props.full_name).lower()
        ):
            return device
    return None


def _converted_model(core, model, samples: int):
    """The converted network, from the cache next to the PyTorch checkpoint after the first time."""
    import openvino as ov

    cache = os.path.join(torch.hub.get_dir(), "openvino_htdemucs")
    path = os.path.join(cache, "model.xml")
    if not os.path.isfile(path):
        print("[nightingale:LOG] Converting Demucs for OpenVINO (first time only)", flush=True)
        mix = torch.randn(1, model.audio_channels, samples) * 0.1
        with torch.no_grad():
            magnitude = model._magnitude(model._spec(mix))
            converted = ov.convert_model(
                _Core(model),
                example_input=(mix, magnitude),
                input=[list(mix.shape), list(magnitude.shape)],
            )
        os.makedirs(os.path.dirname(cache), exist_ok=True)
        # Renamed when complete, so an interrupted conversion is never used.
        partial = tempfile.mkdtemp(dir=os.path.dirname(cache))
        try:
            ov.save_model(converted, os.path.join(partial, "model.xml"), compress_to_fp16=False)
            shutil.rmtree(cache, ignore_errors=True)
            os.rename(partial, cache)
        finally:
            shutil.rmtree(partial, ignore_errors=True)
    return core.read_model(path)


def accelerate(bag) -> None:
    """Make the loaded Demucs model run on a discrete Intel GPU.

    Does nothing without OpenVINO or such a GPU, and goes back to PyTorch when the GPU fails.
    """
    try:
        import openvino as ov
    except ImportError:
        return

    try:
        core = ov.Core()
        device = _discrete_intel_gpu(core)
        if device is None:
            return
        (model,) = bag.models
        model.eval()
        samples = int(model.segment * model.samplerate)
        # f16 is the default on GPUs, but overflows where Demucs normalizes the spectrogram.
        network = core.compile_model(
            _converted_model(core, model, samples), device, {"INFERENCE_PRECISION_HINT": "f32"},
        )
        name = core.get_property(device, "FULL_DEVICE_NAME")
    except Exception as e:
        print(f"[nightingale:LOG] OpenVINO setup failed, separating on the CPU: {e}", flush=True)
        return

    run_on_cpu = model.forward

    def forward(mix):
        nonlocal network
        if network is None or mix.shape[-1] != samples:
            return run_on_cpu(mix)
        z = model._spec(mix)
        try:
            result = network([mix.numpy(), model._magnitude(z).numpy()])
        except Exception as e:
            print(f"[nightingale:LOG] OpenVINO failed, continuing on the CPU: {e}", flush=True)
            network = None
            return run_on_cpu(mix)
        freq, time = (torch.from_numpy(np.array(result[i])) for i in (0, 1))
        return time + model._ispec(model._mask(z, freq), samples)

    model.forward = forward
    print(f"[nightingale:LOG] Separating with OpenVINO on {name}", flush=True)
