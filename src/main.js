'use strict';
const { app, BrowserWindow, ipcMain, shell, dialog, globalShortcut, nativeTheme, powerSaveBlocker } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const Store = require('./store');
const Auth = require('./auth');
const YouTube = require('./youtube');

const UI_DIR = path.join(__dirname, 'ui');
const PREFERRED_PORT = 47821;

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling');
app.setAppUserModelId('local.alai.music');

let win = null;
function log(...a) {
  try {
    const f = path.join(app.getPath('userData'), 'alai.log');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.appendFileSync(f, new Date().toISOString() + ' ' + a.map(String).join(' ') + '\n');
  } catch {}
}
process.on('uncaughtException', (e) => log('uncaught', e && e.stack || e));
process.on('unhandledRejection', (e) => log('unhandled', e && e.stack || e));
let store, auth, yt, baseUrl;
let normalBounds = null;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml',
};

const CSP = [
  "default-src 'self'",
  "script-src 'self' https://www.youtube.com",
  "frame-src https://www.youtube.com",
  "img-src 'self' data: blob: https://*.ytimg.com https://*.ggpht.com https://*.googleusercontent.com",
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'self'",
].join('; ');

const wallDir = () => path.join(app.getPath('userData'), 'wallpapers');

// The UI is served over http://localhost because YouTube refuses embeds
// that arrive without an HTTP Referer (player error 153), which file:// causes.
function startServer() {
  const server = http.createServer((req, res) => {
    const host = (req.headers.host || '').split(':')[0];
    if (host !== 'localhost' && host !== '127.0.0.1') { res.writeHead(403); return res.end(); }
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
    catch { res.writeHead(400); return res.end(); }
    let root = UI_DIR;
    if (pathname.startsWith('/user-wall/')) { root = wallDir(); pathname = pathname.slice('/user-wall'.length); }
    const file = path.join(root, pathname === '/' ? 'index.html' : pathname);
    if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Content-Security-Policy': CSP,
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Cache-Control': 'no-store',
      });
      res.end(data);
    });
  });
  return new Promise((resolve) => {
    const tryPort = (port, last) => {
      const onErr = (e) => { log('server port', port, e.message); if (!last) tryPort(0, true); else resolve(PREFERRED_PORT); };
      server.once('error', onErr);
      server.listen(port, '127.0.0.1', () => { server.removeListener('error', onErr); resolve(server.address().port); });
    };
    tryPort(PREFERRED_PORT, false);
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 840, minWidth: 1120, minHeight: 720,
    backgroundColor: '#0b1a1d',
    title: 'Alai Music',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#e8fbf6', height: 38 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      backgroundThrottling: false, // fade timers must keep running when minimised
    },
  });
  win.setMenuBarVisibility(false);
  win.once('ready-to-show', () => { win.show(); win.focus(); });
  setTimeout(() => { if (win && !win.isVisible()) { log('show fallback'); win.show(); win.focus(); } }, 3000);
  win.webContents.on('did-fail-load', (e, code, desc) => { log('load fail', code, desc); if (win) { win.show(); setTimeout(() => win && win.loadURL(baseUrl + '/'), 1000); } });
  win.webContents.on('render-process-gone', (e, d) => { log('renderer gone', d && d.reason); if (win) win.reload(); });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(baseUrl)) e.preventDefault(); });
  win.loadURL(baseUrl + '/');
  win.on('closed', () => { win = null; });
}

// Low-pass "muffle" inside one YouTube frame. The frame is found by the
// deck=a / deck=b marker that the renderer puts in the embed address.
function muffleScript(hz, seconds, start) {
  return `(async () => {
    if (window.__alaiBusy) await window.__alaiBusy;
    const v = document.querySelector('video');
    if (!v) return 'no-video';
    let m = window.__alai;
    if (!m || m.v !== v) {
      if (${hz} >= 20000 && !${start}) return 'idle';
      if (!String(v.currentSrc).startsWith('blob:')) return 'skipped';
      const c = new AudioContext();
      // Attach only once audio is really running, or the song would go silent.
      window.__alaiBusy = Promise.race([c.resume(), new Promise((r) => setTimeout(r, 500))]);
      await window.__alaiBusy;
      window.__alaiBusy = null;
      if (c.state !== 'running') { c.close(); return 'suspended'; }
      if (m) m.c.close();
      const s = c.createMediaElementSource(v);
      const f = c.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 22000; f.Q.value = 0.7;
      s.connect(f); f.connect(c.destination);
      m = window.__alai = { c, f, v };
    }
    m.c.resume();
    const now = m.c.currentTime, p = m.f.frequency;
    p.cancelScheduledValues(now);
    p.setValueAtTime(${start} || Math.max(40, p.value), now);
    p.exponentialRampToValueAtTime(${hz}, now + ${seconds});
    return 'ok';
  })()`;
}

async function muffle(deck, hz, seconds, start) {
  if (!win || (deck !== 'a' && deck !== 'b')) return 'bad';
  const safeHz = Math.min(22000, Math.max(120, Number(hz) || 22000));
  const safeSec = Math.min(20, Math.max(0.05, Number(seconds) || 0.05));
  const safeStart = start ? Math.min(22000, Math.max(120, Number(start) || 0)) : 0;
  const frame = win.webContents.mainFrame.framesInSubtree.find((f) => {
    try {
      const u = new URL(f.url);
      return u.hostname === 'www.youtube.com' && u.searchParams.get('deck') === deck;
    } catch { return false; }
  });
  if (!frame) return 'no-frame';
  try { return await frame.executeJavaScript(muffleScript(safeHz, safeSec, safeStart), true); }
  catch { return 'failed'; }
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!event.senderFrame || !event.senderFrame.url.startsWith(baseUrl)) return { ok: false, error: 'blocked' };
    try { return { ok: true, data: await fn(...args) }; }
    catch (e) { return { ok: false, error: String((e && e.message) || e), code: e && e.code }; }
  });
}

function registerIpc() {
  handle('state:get', () => ({
    settings: store.get('settings', {}),
    library: store.get('library', {}),
    session: store.get('session', {}),
    auth: auth.status(),
  }));
  handle('state:set', (key, value) => {
    if (['settings', 'library', 'session'].includes(key)) store.set(key, value);
  });

  handle('auth:importFile', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Google client_secret JSON file select pannunga',
      filters: [{ name: 'JSON', extensions: ['json'] }], properties: ['openFile'],
    });
    if (r.canceled) return auth.status();
    let json;
    try { json = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')); }
    catch { throw new Error('Adhu sariyaana JSON file illa.'); }
    if (!json.installed) throw new Error('"Desktop app" type OAuth client JSON venum (Web client venaam).');
    auth.setClient(json.installed.client_id, json.installed.client_secret);
    return auth.status();
  });
  handle('auth:setClient', (id, secret) => { auth.setClient(id, secret); return auth.status(); });
  handle('auth:signIn', async () => { await auth.signIn(); if (win) { win.show(); win.focus(); } return auth.status(); });
  handle('auth:cancel', () => auth.cancel());
  handle('auth:signOut', async () => { await auth.signOut(); yt.clearCache(); return auth.status(); });
  handle('auth:status', () => auth.status());

  handle('yt:me', () => yt.me());
  handle('yt:playlists', () => yt.playlists());
  handle('yt:liked', () => yt.liked());
  handle('yt:playlist', (id) => yt.playlistTracks(id));
  handle('yt:search', (q, musicOnly) => yt.search(q, musicOnly));
  handle('yt:trending', (region) => yt.trending(region));
  handle('yt:videos', (ids) => yt.videos(ids));
  handle('yt:oembed', (id) => yt.oembed(id));
  handle('yt:rate', (id, rating) => yt.rate(id, rating));

  handle('audio:muffle', muffle);

  handle('wall:add', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Wallpaper images',
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] }],
      properties: ['openFile', 'multiSelections'],
    });
    if (r.canceled) return listWalls();
    fs.mkdirSync(wallDir(), { recursive: true });
    r.filePaths.forEach((p, i) => {
      fs.copyFileSync(p, path.join(wallDir(), `${Date.now()}-${i}${path.extname(p).toLowerCase()}`));
    });
    return listWalls();
  });
  handle('wall:list', () => listWalls());
  handle('wall:remove', (name) => {
    const file = path.join(wallDir(), path.basename(String(name)));
    if (fs.existsSync(file)) fs.unlinkSync(file);
    return listWalls();
  });

  handle('win:theme', (dark) => {
    nativeTheme.themeSource = dark === null ? 'system' : dark ? 'dark' : 'light';
  });
  handle('win:symbols', (color) => {
    if (win && process.platform === 'win32') win.setTitleBarOverlay({ color: '#00000000', symbolColor: color, height: 38 });
  });
  handle('win:mini', (on) => {
    if (!win) return;
    if (on) {
      normalBounds = win.getBounds();
      if (win.isMaximized()) win.unmaximize();
      win.setMinimumSize(440, 500);
      win.setSize(440, 500);
      win.setAlwaysOnTop(true, 'floating');
    } else {
      win.setAlwaysOnTop(false);
      if (normalBounds) win.setBounds(normalBounds);
      win.setMinimumSize(1120, 720);
    }
  });
}

function listWalls() {
  try { return fs.readdirSync(wallDir()).filter((n) => MIME[path.extname(n).toLowerCase()]); }
  catch { return []; }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.whenReady().then(async () => {
    log('starting', app.getVersion());
    try { powerSaveBlocker.start('prevent-app-suspension'); } catch {}
    store = new Store(path.join(app.getPath('userData'), 'alai-data.json'));
    auth = new Auth(store);
    yt = new YouTube(auth, store);
    baseUrl = `http://localhost:${await startServer()}`;
    registerIpc();
    createWindow();
    for (const [key, cmd] of [['MediaPlayPause', 'toggle'], ['MediaNextTrack', 'next'], ['MediaPreviousTrack', 'prev']]) {
      globalShortcut.register(key, () => win && win.webContents.send('media', cmd));
    }
  }).catch((e) => { log('startup failed', e && e.stack || e); try { createWindow(); } catch {} });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => { globalShortcut.unregisterAll(); if (store) store.flush(); });
}
