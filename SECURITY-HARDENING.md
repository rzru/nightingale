# Hardened deployment

The self-hosted server listens on 0.0.0.0:8080 by default. Set NIGHTINGALE_ADMIN_PASSWORD to a unique random password of at least 16 bytes. The HTTP Basic username is admin. Use HTTPS through a trusted reverse proxy, preserve Host, overwrite X-Forwarded-Proto, and restrict direct backend access when using a proxy. Do not expose plain HTTP to the internet.

For fresh vendor installations, configure NIGHTINGALE_FFMPEG_URL and NIGHTINGALE_UV_URL to immutable HTTPS release URLs and NIGHTINGALE_FFMPEG_BLAKE3 and NIGHTINGALE_UV_BLAKE3 to independently trusted BLAKE3 archive digests. Do not derive trust solely from the downloaded archive. Existing binaries are not reverified.

Set NIGHTINGALE_ROTATE_PAIRING_TOKEN=1 for one restart to invalidate old pairing links; remove it afterwards to preserve the new link. Existing guest cookies expire after 12 hours but the pairing link remains valid until rotation.

Back up the credential seed securely and separately from encrypted configuration. Native OS key storage is not yet implemented. Credential encryption failure can result in an empty saved credential.

## Release gate

This branch has not been compiled or integration-tested. Before deployment verify administrator login, guest QR pairing, guest command and event isolation, audio range playback, WebSocket reconnection, reverse proxy HTTPS, legacy credential migration, and fresh vendor installation on each supported platform. Bundled trusted vendor digests and OS-native credential storage remain outstanding.
