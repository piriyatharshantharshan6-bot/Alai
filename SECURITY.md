# Security

- No secrets are shipped with the app; each user imports their own Google
  OAuth client JSON. Never commit or share that file.
- OAuth uses the system browser with PKCE; tokens are encrypted at rest with
  Electron safeStorage (Windows DPAPI). If encryption is unavailable, secrets
  are kept in memory only for the session — never written in plaintext.
- Requested YouTube scopes: `youtube.readonly` + `youtube.force-ssl` only.
- The installer is unsigned; verify the SHA-256 in the Release notes.

Found a vulnerability? Open a GitHub issue (without any private data) or
contact the maintainer privately.
