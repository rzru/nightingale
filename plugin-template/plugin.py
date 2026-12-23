#!/usr/bin/env python3
"""Minimal Nightingale data source plugin template."""

import json
import math
import struct
import sys
import wave

SAMPLE_RATE = 44_100
TONE_SECONDS = 2
DEFAULTS = {
    "api_token": "",
    "max_results": 10,
    "tone_hz": "440",
    "verbose": False,
}


class Plugin:
    def __init__(self):
        self.config = {}

    def setting(self, key):
        value = self.config.get(key, DEFAULTS[key])
        if value is None:
            return DEFAULTS[key]
        return value

    def tone_hz(self):
        try:
            value = int(self.setting("tone_hz"))
        except (TypeError, ValueError):
            return 440
        return value if value in (440, 880) else 440

    def log(self, message):
        if self.setting("verbose") is True:
            sys.stderr.write(f"example plugin: {message}\n")
            sys.stderr.flush()

    def handle(self, request):
        verb = request.get("verb")
        if verb == "capabilities":
            return {"ok": True, "capabilities": ["search", "download"]}
        if verb == "health":
            return {"ok": True}
        if verb == "get_config":
            return {"ok": True, "config": self.config}
        if verb == "set_config":
            config = request.get("config")
            self.config = config if isinstance(config, dict) else {}
            return {"ok": True}
        if verb == "search":
            return {"ok": True, "results": [self.demo_result(request.get("query"))]}
        if verb == "resolve":
            if request.get("ref_id") != "demo":
                return {"ok": False, "error": "unknown ref_id"}
            return {"ok": True, "result": self.demo_result("resolve")}
        if verb == "download":
            return self.download(request.get("ref_id"), request.get("dest"))
        return {"ok": False, "error": f"unsupported verb: {verb}"}

    def demo_result(self, query):
        title = f"Example plugin result for {(query or '').strip()}"
        return {
            "ref_id": "demo",
            "title": title,
            "artist": "Nightingale Plugin Template",
            "album": None,
            "genre": None,
            "duration_secs": float(TONE_SECONDS),
            "is_video": False,
            "cover_url": None,
            "container": "wav",
        }

    def download(self, ref_id, dest):
        if ref_id != "demo":
            return {"ok": False, "error": "unknown ref_id"}
        if not isinstance(dest, str) or not dest:
            return {"ok": False, "error": "missing download destination"}
        self.log(f"writing {self.tone_hz()} Hz tone to {dest}")
        emit({"event": "download_progress", "ref_id": "demo", "pct": 50})
        try:
            write_tone(dest, self.tone_hz())
        except OSError as error:
            return {"ok": False, "error": f"failed writing destination: {error}"}
        emit({"event": "download_progress", "ref_id": "demo", "pct": 100})
        return {"ok": True, "file_hash": "", "path": dest}


def write_tone(path, tone_hz):
    samples = SAMPLE_RATE * TONE_SECONDS
    frames = bytearray()
    for sample in range(samples):
        seconds = sample / SAMPLE_RATE
        amplitude = math.sin(seconds * tone_hz * math.tau) * 0.25
        frames.extend(struct.pack("<h", int(amplitude * 32767)))
    with wave.open(path, "wb") as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(SAMPLE_RATE)
        output.writeframes(bytes(frames))


def emit(message):
    sys.stdout.write(json.dumps(message, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def main():
    plugin = Plugin()
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            request = json.loads(line)
        except json.JSONDecodeError:
            sys.stderr.write("example plugin: ignored invalid JSON request\n")
            sys.stderr.flush()
            continue
        if not isinstance(request, dict) or not isinstance(request.get("req_id"), int):
            continue
        try:
            response = plugin.handle(request)
        except Exception as error:
            response = {"ok": False, "error": str(error)[:500]}
        response["req_id"] = request["req_id"]
        emit(response)


if __name__ == "__main__":
    main()
