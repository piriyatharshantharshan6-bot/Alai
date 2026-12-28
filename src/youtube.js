'use strict';
// YouTube Data API v3. Search has its own small daily limit (100 calls),
// so search results are cached and everything else avoids search.
const { net } = require('electron');

const API = 'https://www.googleapis.com/youtube/v3/';
const SEARCH_TTL = 3 * 24 * 3600 * 1000;
const MAX_LIST = 1000;

function seconds(iso) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso || '');
  if (!m) return 0;
  return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0);
}
const thumb = (t) => ((t && (t.medium || t.high || t.default)) || {}).url || '';

class YouTube {
  constructor(auth, store) { this.auth = auth; this.store = store; }

  async call(path, params = {}, { method = 'GET', retried = false } = {}) {
    const token = await this.auth.accessToken();
    const url = API + path + '?' + new URLSearchParams(params);
    let res;
    try { res = await net.fetch(url, { method, signal: AbortSignal.timeout(20000), headers: { Authorization: `Bearer ${token}` } }); }
    catch { throw new Error('Internet connection check pannunga.'); }
    if (res.status === 401 && !retried) {
      await this.auth.accessToken(true);
      return this.call(path, params, { method, retried: true });
    }
    if (res.status === 204) return {};
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const reason = json.error?.errors?.[0]?.reason || '';
      let message = json.error?.message || `YouTube error ${res.status}`;
      if (/quota|rateLimit/i.test(reason + message)) message = 'Innaikku YouTube API limit mudinjiduchu (search 100/day). Library, playlists, saved songs try pannunga.';
      else if (/accessNotConfigured|has not been used|disabled/i.test(reason + message)) message = 'Google Cloud-la "YouTube Data API v3" enable pannunga.';
      else if (reason === 'youtubeSignupRequired') message = 'Indha Google account-la YouTube channel illa. youtube.com-la oru thadava channel create pannunga.';
      const e = new Error(message.replace(/<[^>]+>/g, ''));
      e.code = reason;
      throw e;
    }
    return json;
  }

  track(v) {
    return {
      id: v.id,
      title: v.snippet.title,
      artist: (v.snippet.channelTitle || '').replace(/ - Topic$/, ''),
      thumb: thumb(v.snippet.thumbnails),
      duration: seconds(v.contentDetails?.duration),
      live: v.snippet.liveBroadcastContent === 'live',
      category: v.snippet.categoryId,
      embeddable: v.status ? v.status.embeddable !== false : true,
    };
  }

  // Full details for many ids, keeping the given order. Deleted, private and
  // non-embeddable videos drop out because the player cannot play them.
  async videos(ids) {
    const out = new Map();
    for (let i = 0; i < ids.length; i += 50) {
      const r = await this.call('videos', { part: 'snippet,contentDetails,status', id: ids.slice(i, i + 50).join(','), maxResults: 50 });
      for (const v of r.items || []) out.set(v.id, this.track(v));
    }
    return ids.map((id) => out.get(id)).filter((t) => t && t.embeddable);
  }

  async me() {
    const r = await this.call('channels', { part: 'snippet', mine: 'true' });
    const c = r.items?.[0];
    return c ? { name: c.snippet.title, avatar: thumb(c.snippet.thumbnails) } : { name: 'You', avatar: '' };
  }

  async playlists() {
    const out = [];
    let pageToken = '';
    do {
      const r = await this.call('playlists', { part: 'snippet,contentDetails', mine: 'true', maxResults: 50, ...(pageToken && { pageToken }) });
      for (const p of r.items || []) out.push({ id: p.id, title: p.snippet.title, thumb: thumb(p.snippet.thumbnails), count: p.contentDetails.itemCount });
      pageToken = r.nextPageToken || '';
    } while (pageToken);
    return out;
  }

  async liked() {
    const out = [];
    let pageToken = '';
    do {
      const r = await this.call('videos', { part: 'snippet,contentDetails,status', myRating: 'like', maxResults: 50, ...(pageToken && { pageToken }) });
      for (const v of r.items || []) out.push(this.track(v));
      pageToken = r.nextPageToken || '';
    } while (pageToken && out.length < MAX_LIST);
    return out.filter((t) => t.embeddable);
  }

  async playlistTracks(playlistId) {
    const ids = [];
    let pageToken = '';
    do {
      const r = await this.call('playlistItems', { part: 'contentDetails', playlistId, maxResults: 50, ...(pageToken && { pageToken }) });
      for (const it of r.items || []) ids.push(it.contentDetails.videoId);
      pageToken = r.nextPageToken || '';
    } while (pageToken && ids.length < MAX_LIST);
    return this.videos(ids);
  }

  async search(q, musicOnly) {
    q = String(q || '').trim().slice(0, 120);
    if (!q) return [];
    const key = (musicOnly ? 'm:' : 'a:') + q.toLowerCase();
    const cache = this.store.get('searchCache', {});
    if (cache[key] && Date.now() - cache[key].at < SEARCH_TTL) return cache[key].items;
    const r = await this.call('search', {
      part: 'id', q, type: 'video', maxResults: 50,
      videoEmbeddable: 'true', videoSyndicated: 'true',
      ...(musicOnly && { videoCategoryId: '10' }),
    });
    const items = await this.videos((r.items || []).map((i) => i.id.videoId).filter(Boolean));
    cache[key] = { at: Date.now(), items };
    const keys = Object.keys(cache).sort((a, b) => cache[b].at - cache[a].at);
    for (const old of keys.slice(40)) delete cache[old];
    this.store.set('searchCache', cache);
    return items;
  }

  async trending(region) {
    const r = await this.call('videos', {
      part: 'snippet,contentDetails,status', chart: 'mostPopular', videoCategoryId: '10',
      regionCode: /^[A-Z]{2}$/.test(region) ? region : 'IN', maxResults: 40,
    });
    return (r.items || []).map((v) => this.track(v)).filter((t) => t.embeddable);
  }

  // Works without sign-in, for pasted links.
  async oembed(id) {
    if (!/^[\w-]{11}$/.test(id)) throw new Error('Link sariyilla.');
    const url = 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id);
    const res = await net.fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error('Indha video-va app-kulla play panna mudiyadhu.');
    const j = await res.json();
    return { id, title: j.title, artist: j.author_name, thumb: j.thumbnail_url, duration: 0 };
  }

  async rate(id, rating) {
    await this.call('videos/rate', { id, rating: rating === 'like' ? 'like' : 'none' }, { method: 'POST' });
  }

  clearCache() { this.store.set('searchCache', {}); }
}
module.exports = YouTube;
