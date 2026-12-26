---
title: Troubleshooting
---

## First Launch Takes Too Long

The initial setup downloads Python, PyTorch, ML models, and video backgrounds. On a slow connection this can take 10–20 minutes. Subsequent launches skip setup entirely.

## Analysis Fails

If song analysis fails:

1. Click the failed analysis badge to open the analyzer's own failure log — FFmpeg output, memory errors, and tracebacks are kept instead of a generic message — and copy it if you need to share it
2. Check **Settings → Log** for the live application log around the failure
3. Ensure you have enough disk space (~5 GB for models and cache)
4. Try selecting **Re-run Setup** from the sidebar actions menu to reset the vendor environment
5. GPU memory errors may occur with very long songs — CPU fallback will be used automatically

## App Seems Stuck or an Error Disappears

Open **Settings → Log** to watch the application log live while you reproduce the problem. The same entries are written to `nightingale.log` in the config folder (`nightingale.log` in the data folder for self-hosted installs). A failed analysis also keeps its own log behind the failure badge in the song list.

## No Sound

- Verify your audio output device is correctly configured
- Check that the audio file format is supported (`.mp3`, `.flac`, `.ogg`, `.opus`, `.wav`, `.m4a`, `.aac`, `.wma`, `.aiff`, `.aif`)
- Try a different audio file to rule out file-specific issues

## Microphone Not Detected

- Press `N` to cycle through available microphones
- Press `R` to toggle mic monitoring if you want live monitor audio
- Ensure microphone permissions are granted to the application
- On macOS, check System Settings > Privacy & Security > Microphone

## GPU Acceleration Not Working

The analyzer auto-detects the best backend:

- **NVIDIA GPU**: Requires CUDA-compatible drivers
- **Apple Silicon**: Uses MPS backend (some operations fall back to CPU)
- **Intel Arc**: Linux only, for Demucs. Requires `intel-opencl-icd`
- **CPU**: Always works as a fallback

Check the setup progress screen for which backend was detected.

## Updates

The auto-updater runs on **macOS and Windows only** — Linux ships without it. If you're on Linux and the **Update** dialog says "Auto-update isn't supported on Linux", that's expected. Click **Open GitHub Releases** to grab the new `.deb` or `.rpm` and install it the normal way for your distro.

If the **Update** dialog reports a problem on macOS or Windows:

- **Stuck on "Checking for updates…"** — the update server couldn't be reached. Confirm you have a working internet connection and that GitHub is reachable; the manifest is fetched from `github.com/rzru/nightingale/releases/latest`. If the dialog shows a Wi-Fi-off icon, you're offline.
- **"Couldn't reach the update server" / network error** — same cause as above. Click **Retry** once your connection is back, or download the new build manually from the [Releases](https://github.com/rzru/nightingale/releases) page.
- **"Signature error"** — the downloaded bundle didn't match the public key baked into the app. This usually means you're running an unofficial build. Re-download Nightingale from the [Releases](https://github.com/rzru/nightingale/releases) page and try again.

## Reset Everything

To completely reset Nightingale, delete your selected data directory. If you use the default location:

```bash
rm -rf ~/.nightingale
```

If you use a custom data folder, delete that folder instead, then relaunch and run setup again.
