# Alai Music 🎵

A personal YouTube music player for Windows — your playlists, liked songs and
search in a clean desktop app with crossfade, queue, favourites and a muffle
effect. Built with Electron.

![Screenshot placeholder](docs/screenshot.png)
<!-- TODO: add a real screenshot at docs/screenshot.png -->

## Features
- Sign in with your own Google account (system browser + PKCE)
- Playlists, liked songs, search, queue, shuffle/repeat, favourites, recents
- Crossfade between songs, stall recovery (no skip-looping)
- Windows media session support (shows in PixelPerch / volume flyout)
- Login token encrypted with Windows DPAPI; no tracking, no account of ours

## Install (Windows)
1. Download `AlaiMusic-Setup.exe` from the **Releases** page.
2. Run it. Windows SmartScreen may warn "Unknown publisher" because the
   installer is not code-signed — click **More info → Run anyway**.
3. It installs per-user (no admin needed) and keeps your login/settings on upgrade.

## First-time setup: your own Google OAuth client
Alai Music ships with **no** API keys. Each user creates their own (free):
1. Go to Google Cloud Console → create a project.
2. Enable **YouTube Data API v3**.
3. APIs & Services → Credentials → Create OAuth client ID → **Desktop app**.
4. Download the client JSON.
5. In Alai Music → Settings → import that JSON, then sign in.

Scopes requested are the minimum: `youtube.readonly` + `youtube.force-ssl`
(the second is only for like/unlike). **Never share your client JSON/secret.**

## Privacy
Everything stays on your PC. No analytics, no tracking, no server of ours.
Your Google token is encrypted with Windows DPAPI and only talks to Google/YouTube.

## Build from source
```
npm ci
npm test
npm run dist
```

## License
MIT — see [LICENSE](LICENSE).
