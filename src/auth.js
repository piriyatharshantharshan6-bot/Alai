'use strict';
// Google OAuth for desktop apps: system browser + loopback redirect + PKCE.
const http = require('http');
const crypto = require('crypto');
const { shell, safeStorage, net } = require('electron');

const SCOPE = 'https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/youtube.force-ssl';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

class Auth {
  constructor(store) {
    this.store = store;
    this.pending = null;
    this.access = null;
    this.sessionOnly = {}; // secrets kept in memory only when encryption unavailable
  }
  seal(key, obj) {
    if (safeStorage.isEncryptionAvailable()) {
      delete this.sessionOnly[key];
      return { enc: safeStorage.encryptString(JSON.stringify(obj)).toString('base64') };
    }
    // No plaintext fallback: never persist secrets unencrypted.
    console.warn('[alai] safeStorage encryption unavailable; keeping', key, 'in memory for this session only (not saved to disk).');
    this.sessionOnly[key] = obj;
    return null;
  }
  open(key) {
    if (this.sessionOnly[key]) return this.sessionOnly[key];
    const v = this.store.get(key);
    if (!v) return null;
    try {
      if (v.enc) return JSON.parse(safeStorage.decryptString(Buffer.from(v.enc, 'base64')));
      if (v.raw) { // legacy plaintext from older version: migrate or drop, never keep
        const obj = JSON.parse(v.raw);
        this.store.set(key, this.seal(key, obj));
        return obj;
      }
      return null;
    } catch { return null; }
  }
  setClient(id, secret) {
    id = String(id || '').trim();
    secret = String(secret || '').trim();
    if (!/\.apps\.googleusercontent\.com$/.test(id)) throw new Error('Client ID ".apps.googleusercontent.com" nu mudiyanum.');
    if (!secret) throw new Error('Client secret um venum.');
    this.store.set('client', this.seal('client', { id, secret }));
    this.store.set('token', null); delete this.sessionOnly.token;
    this.access = null;
  }
  status() {
    return { hasClient: !!this.open('client'), signedIn: !!this.open('token') };
  }

  async tokenRequest(params) {
    const res = await net.fetch(TOKEN_URL, { signal: AbortSignal.timeout(15000),
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const e = new Error(json.error_description || json.error || `Google error ${res.status}`);
      e.code = json.error;
      throw e;
    }
    return json;
  }

  async signIn() {
    const client = this.open('client');
    if (!client) throw new Error('Mudhalla Settings-la Google client JSON import pannunga.');
    this.cancel();
    const verifier = b64url(crypto.randomBytes(48));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const state = b64url(crypto.randomBytes(16));

    const { code, redirectUri } = await new Promise((resolve, reject) => {
      let redirect = '';
      const finish = (err, value) => {
        clearTimeout(timer);
        this.pending = null;
        server.close();
        if (err) reject(err); else resolve(value);
      };
      const server = http.createServer((req, res) => {
        const url = new URL(req.url, redirect);
        if (url.searchParams.get('state') !== state) { res.writeHead(404); return res.end(); }
        const got = url.searchParams.get('code');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' });
        res.end(`<!doctype html><meta charset="utf-8"><body style="font:18px Segoe UI,sans-serif;background:#0b1a1d;color:#e8fbf6;display:grid;place-items:center;height:90vh"><div>${got ? 'Sign in aachu. Indha tab-a close pannittu Alai Music-ku ponga.' : 'Sign in cancel aachu.'}</div>`);
        if (got) finish(null, { code: got, redirectUri: redirect });
        else finish(new Error('Sign in cancel aachu.'));
      });
      const timer = setTimeout(() => finish(new Error('Sign in time out aachu. Marubadiyum try pannunga.')), 5 * 60 * 1000);
      this.pending = () => finish(new Error('Sign in cancel aachu.'));
      server.on('error', (e) => finish(e));
      server.listen(0, '127.0.0.1', () => {
        redirect = `http://127.0.0.1:${server.address().port}`;
        const q = new URLSearchParams({
          client_id: client.id, redirect_uri: redirect, response_type: 'code', scope: SCOPE,
          code_challenge: challenge, code_challenge_method: 'S256', state,
          access_type: 'offline', prompt: 'consent',
        });
        shell.openExternal(`${AUTH_URL}?${q}`);
      });
    });

    const t = await this.tokenRequest({
      client_id: client.id, client_secret: client.secret, code,
      code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirectUri,
    });
    if (!t.refresh_token) throw new Error('Google refresh token tharala. Marubadiyum sign in pannunga.');
    if (t.scope && !SCOPE.split(' ').every((sc) => t.scope.split(' ').includes(sc))) throw new Error('YouTube permission tick pannala. Marubadiyum sign in panni allow pannunga.');
    this.store.set('token', this.seal('token', { refresh: t.refresh_token }));
    this.access = { value: t.access_token, expires: Date.now() + (t.expires_in - 60) * 1000 };
  }

  cancel() { if (this.pending) this.pending(); }

  async accessToken(force) {
    if (!force && this.access && Date.now() < this.access.expires) return this.access.value;
    const client = this.open('client');
    const token = this.open('token');
    if (!client || !token) { const e = new Error('Google-la sign in pannunga.'); e.code = 'signed_out'; throw e; }
    try {
      const t = await this.tokenRequest({
        client_id: client.id, client_secret: client.secret,
        refresh_token: token.refresh, grant_type: 'refresh_token',
      });
      this.access = { value: t.access_token, expires: Date.now() + (t.expires_in - 60) * 1000 };
      return this.access.value;
    } catch (e) {
      if (e.code === 'invalid_grant') {
        this.store.set('token', null); delete this.sessionOnly.token;
        const err = new Error('Login expire aachu. Marubadiyum sign in pannunga.');
        err.code = 'signed_out';
        throw err;
      }
      throw e;
    }
  }

  async signOut() {
    const token = this.open('token');
    this.store.set('token', null); delete this.sessionOnly.token;
    this.access = null;
    if (token) {
      try {
        await net.fetch(REVOKE_URL, { signal: AbortSignal.timeout(10000),
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: token.refresh }).toString(),
        });
      } catch { /* offline: local sign-out is still done */ }
    }
  }
}
module.exports = Auth;
