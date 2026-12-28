# Changelog

## 1.0.2
- Security: reduced YouTube OAuth scope to `youtube.readonly` +
  `youtube.force-ssl` (was full `auth/youtube`). You may need to sign in once
  again to grant the new, smaller permission.
- Security: removed plaintext fallback for stored secrets — if Windows
  encryption is unavailable, secrets stay in memory for the session only.
- Windows media session support: song name/controls now show in PixelPerch
  and the Windows volume flyout.

## 1.0.1
- Window always opens (3s fallback), load-fail retry, crash reload, log file.
- Stuck-song recovery instead of skipping; no rapid skip loop.
- Muffle effect off by default; API timeouts; background playback.
