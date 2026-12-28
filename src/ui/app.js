/* global AlaiEngine, AlaiWalls, YT */
(function () {
  'use strict';
  const api = window.alai;
  const $ = (s) => document.querySelector(s);

  const ICONS = {
    home: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    library: '<path d="M5 4v16M10 4v16M14 5l5 15"/>',
    heart: '<path d="M12 20S4 15 4 9.200a4.200 4.200 0 0 1 8-2 4.200 4.200 0 0 1 8 2C20 15 12 20 12 20z"/>',
    like: '<path d="M7 11v9H4v-9zM7 11l4-7c3 0 2.500 3 2 6h5.500a1.500 1.500 0 0 1 1.500 2l-2 7a1.500 1.500 0 0 1-1.500 1H7"/>',
    clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3.500 2"/>',
    image: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 17 5-5 4 4 3-3 4 4"/><circle cx="15.500" cy="9.500" r="1.200"/>',
    gear: '<path d="M4 8h10M18 8h2M4 16h2M10 16h10"/><circle cx="16" cy="8" r="2.200"/><circle cx="8" cy="16" r="2.200"/>',
    play: '<path d="M8 5v14l11-7z"/>',
    pause: '<path d="M7 5h3v14H7zM14 5h3v14h-3z"/>',
    next: '<path d="M6 6v12l9-6zM17 6h1.500v12H17z"/>',
    prev: '<path d="M18 6v12l-9-6zM5.500 6H7v12H5.500z"/>',
    shuffle: '<path d="M4 7h3c5 0 5 10 10 10h3M4 17h3c2 0 3-1.500 4-3.500M14 9c1-1.300 2-2 3-2h3M18 4l3 3-3 3M18 14l3 3-3 3"/>',
    repeat: '<path d="M5 11V9a3 3 0 0 1 3-3h11M16 3l3 3-3 3M19 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3"/>',
    repeat1: '<path d="M5 11V9a3 3 0 0 1 3-3h11M16 3l3 3-3 3M19 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3M11 10.500l1.500-1v5"/>',
    volume: '<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M18.400 5.600 17 7M7 17l-1.400 1.400"/>',
    moon: '<path d="M20 14.500A8 8 0 0 1 9.500 4a8 8 0 1 0 10.500 10.500z"/>',
    expand: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
    mini: '<rect x="3" y="5" width="18" height="14" rx="2.500"/><rect x="12" y="12" width="6" height="4" rx="1"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    nextup: '<path d="M4 7h11M4 12h11M4 17h7M17 13v7l5-3.500z"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
  };
  // Icon markup is the fixed table above; text from YouTube never goes through innerHTML.
  function icon(name) {
    const s = document.createElement('span');
    s.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[name]}</svg>`;
    return s.firstChild;
  }
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
    return el;
  }
  const fmt = (s) => {
    if (!(s > 0)) return '0:00';
    s = Math.floor(s);
    const m = Math.floor(s / 60), sec = String(s % 60).padStart(2, '0');
    return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
  };
  function toast(msg) {
    const t = h('div', { class: 'toast' }, msg);
    $('#toasts').append(t);
    setTimeout(() => t.remove(), 4500);
  }

  // ---------- state ----------
  const settings = {
    theme: 'dark', wall: 'teal', dim: 38, fade: 6, muffle: false, musicOnly: true,
    region: 'IN', volume: 80, shuffle: false, repeat: 'all', motion: false,
  };
  let library = { favorites: [], recents: [] };
  let account = { hasClient: false, signedIn: false };
  let profile = null;
  let current = { view: 'home' };
  let token = 0; // drops results of views the user already left

  const save = () => api.call('state:set', 'settings', settings);
  const saveLibrary = () => api.call('state:set', 'library', library);

  const queue = new AlaiEngine.Queue();
  let engine = null;
  let pending = null; // song picked before the player finished loading

  // ---------- YouTube decks ----------
  const STATES = { '-1': 'unstarted', 0: 'ended', 1: 'playing', 2: 'paused', 3: 'buffering', 5: 'cued' };
  class Deck {
    constructor(index) {
      this.index = index;
      this.key = index ? 'b' : 'a';
      this.box = $(index ? '#deckB' : '#deckA');
      this.idle = true;
      this.ready = new Promise((resolve) => {
        const frame = h('iframe', {
          src: `https://www.youtube.com/embed/?enablejsapi=1&deck=${this.key}&playsinline=1&rel=0&origin=${encodeURIComponent(location.origin)}`,
          allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
          referrerpolicy: 'strict-origin-when-cross-origin',
        });
        this.box.replaceChildren(frame);
        this.player = new YT.Player(frame, {
          events: {
            onReady: () => { this.ok = true; resolve(); },
            onStateChange: (e) => this.changed(e.data),
            onError: (e) => { if (engine) engine.failed(this.index, e.data); },
          },
        });
      });
    }
    changed(state) {
      if (!engine || this.idle) return;
      if (state === 0) engine.ended(this.index, this.videoId());
      // Keep our buttons right when the user clicks inside the video itself.
      if (this.index === engine.active && !engine.fade) {
        if (state === 2 && engine.playing) engine.playing = false;
        if (state === 1 && !engine.playing) engine.playing = true;
        paintPlay();
      }
    }
    load(id) { this.idle = false; this.player.unMute(); this.player.loadVideoById(id); }
    cue(id, at) { this.idle = false; this.player.cueVideoById(id, at || 0); }
    play() { this.player.playVideo(); }
    pause() { this.player.pauseVideo(); }
    stop() { this.idle = true; if (this.ok) this.player.stopVideo(); }
    seek(s) { this.player.seekTo(s, true); }
    setVolume(v) { if (this.ok) this.player.setVolume(v); }
    time() { return (this.ok && this.player.getCurrentTime()) || 0; }
    duration() { return (this.ok && this.player.getDuration()) || 0; }
    state() { return this.idle ? 'idle' : STATES[this.player.getPlayerState()] || 'unstarted'; }
    videoId() { return (this.ok && this.player.getVideoData && this.player.getVideoData().video_id) || ''; }
  }

  const ERRORS = {
    100: 'Video delete / private',
    101: 'Owner vera app-la play panna allow pannala',
    150: 'Owner vera app-la play panna allow pannala',
    153: 'YouTube player config error (153)',
    timeout: 'Load aagala',
  };

  async function startPlayers() {
    const within = (ms, promise) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
    if (!(window.YT && window.YT.Player)) {
      await within(20000, new Promise((resolve, reject) => {
        window.onYouTubeIframeAPIReady = resolve;
        const s = h('script', { src: 'https://www.youtube.com/iframe_api' });
        s.addEventListener('error', () => { s.remove(); reject(new Error('offline')); });
        document.head.append(s);
      }));
    }
    const decks = [new Deck(0), new Deck(1)];
    await within(20000, Promise.all(decks.map((d) => d.ready)));
    engine = new AlaiEngine.Engine({
      decks, queue,
      onChange: trackChanged,
      onFilter: (deck, hz, sec, from) => api.call('audio:muffle', deck ? 'b' : 'a', hz, sec, from).catch(() => {}),
      onFail: (track, code) => toast(`${ERRORS[code] || 'Play aagala'}: ${track ? track.title : ''} - next paattu`),
    });
    engine.volume = settings.volume;
    engine.fadeSeconds = settings.fade;
    engine.muffle = settings.muffle;

    let last = performance.now(), saved = 0;
    setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.5, (now - last) / 1000);
      last = now;
      engine.tick(dt);
      paintProgress();
      showDecks();
      if (now - saved > 5000 && engine.playing) { saved = now; saveSession(); }
    }, 100);
  }

  function showDecks() {
    const f = engine.fade;
    engine.decks.forEach((d, i) => {
      let opacity = i === engine.active ? 1 : 0;
      if (f) opacity = i === f.to ? Math.min(1, f.progress * 1.4) : 1;
      d.box.style.opacity = opacity;
      d.box.style.zIndex = i === engine.active ? 2 : 1;
      d.box.classList.toggle('on', i === engine.active);
    });
    document.body.classList.toggle('fading', !!f && f.seconds > 2);
  }

  function saveSession() {
    if (!engine) return;
    api.call('state:set', 'session', {
      items: queue.items.slice(0, 500), index: Math.min(queue.index, 499),
      time: engine.loaded ? engine.deck.time() : 0,
    });
  }

  // ---------- playback ----------
  function playList(tracks, start = 0, shuffle) {
    if (!tracks.length) return toast('Inga paattu illa.');
    if (shuffle !== undefined) { settings.shuffle = shuffle; queue.shuffle = shuffle; save(); }
    queue.set(tracks, start);
    paintToggles();
    if (!engine) { pending = true; return toast('Player ready aagudhu...'); }
    engine.errors = 0;
    engine.playIndex(queue.index, engine.playing ? 1.5 : 0);
  }
  function enqueue(track, next) {
    const empty = queue.index < 0;
    queue.add(track, next);
    if (empty) playList(queue.items.slice(), 0);
    else { toast(next ? 'Next-a play aagum' : 'Queue-la add aachu'); renderQueue(); saveSession(); }
  }

  function trackChanged(t) {
    if (!t) return paintPlay();
    $('#stage').classList.add('used');
    $('#nowTitle').textContent = $('#barTitle').textContent = t.title;
    $('#nowArtist').textContent = $('#barArtist').textContent = t.artist || '';
    if (t.thumb) $('#barThumb').src = t.thumb; else $('#barThumb').removeAttribute('src');
    document.title = `${t.title} - Alai Music`;
    updateMediaSession(t);
    library.recents = [t, ...library.recents.filter((x) => x.id !== t.id)].slice(0, 100);
    saveLibrary();
    paintToggles();
    renderQueue();
    markRows();
    saveSession();
  }

  // Windows media session (SMTC): lets PixelPerch / Windows volume flyout show Alai Music.
  let mediaHandlersSet = false;
  function updateMediaSession(t) {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: t.title || 'Alai Music', artist: t.artist || 'Alai Music', album: 'Alai Music',
        artwork: t.thumb ? [{ src: t.thumb, sizes: '512x512', type: 'image/jpeg' }] : [],
      });
      navigator.mediaSession.playbackState = engine && engine.playing ? 'playing' : 'paused';
      if (!mediaHandlersSet) {
        mediaHandlersSet = true;
        const set = (action, fn) => { try { navigator.mediaSession.setActionHandler(action, fn); } catch {} };
        set('play', () => { if (engine && !engine.playing) engine.toggle(); paintPlay(); });
        set('pause', () => { if (engine && engine.playing) engine.toggle(); paintPlay(); });
        set('nexttrack', () => engine && engine.next());
        set('previoustrack', () => engine && engine.prev());
        set('seekto', (d) => { if (engine && d.seekTime != null) engine.seek(d.seekTime); });
      }
    } catch {}
  }
  function paintPlay() {
    const playing = engine && engine.playing;
    if ($('#play').dataset.p === String(!!playing)) return;
    $('#play').dataset.p = String(!!playing);
    $('#play').replaceChildren(icon(playing ? 'pause' : 'play'));
    if ('mediaSession' in navigator) { try { navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'; } catch {} }
  }
  function fill(input) { input.style.setProperty('--fill', `${((input.value - input.min) / (input.max - input.min)) * 100}%`); }
  let seeking = false;
  function paintProgress() {
    paintPlay();
    const t = queue.current();
    if (!t || !engine.loaded) return;
    const d = engine.deck.duration() || t.duration || 0;
    const at = engine.deck.time();
    $('#dur').textContent = fmt(d);
    if (!seeking) {
      $('#cur').textContent = fmt(at);
      $('#seek').value = d ? Math.round((at / d) * 1000) : 0;
      fill($('#seek'));
    }
  }

  function paintToggles() {
    const t = queue.current();
    const fav = t && library.favorites.some((x) => x.id === t.id);
    $('#fav').replaceChildren(icon('heart'));
    $('#fav').className = 'icon heart' + (fav ? ' on' : '');
    $('#shuffle').className = 'icon' + (queue.shuffle ? ' on' : '');
    $('#repeat').className = 'icon' + (queue.repeat !== 'off' ? ' on' : '');
    $('#repeat').replaceChildren(icon(queue.repeat === 'one' ? 'repeat1' : 'repeat'));
    $('#repeat').title = `Repeat: ${queue.repeat}`;
    $('#like').className = 'icon';
  }

  function toggleFav(t) {
    if (!t) return;
    const had = library.favorites.some((x) => x.id === t.id);
    library.favorites = had ? library.favorites.filter((x) => x.id !== t.id) : [t, ...library.favorites];
    saveLibrary();
    toast(had ? 'Favourites-la irundhu eduthachu' : 'Favourites-la save aachu');
    paintToggles();
    if (current.view === 'favorites') show(current);
  }

  // ---------- lists ----------
  function row(t, tracks, i) {
    const act = (name, title, fn) => h('button', { class: 'icon', title, onclick: (e) => { e.stopPropagation(); fn(); } }, icon(name));
    return h('div', {
      class: 'track', tabindex: '0', 'data-id': t.id,
      onclick: () => playList(tracks, i),
      onkeydown: (e) => { if (e.key === 'Enter') playList(tracks, i); },
    },
    t.thumb ? h('img', { src: t.thumb, loading: 'lazy', alt: '' }) : h('span', { class: 'noimg' }),
    h('div', {}, h('b', {}, t.title), h('span', { class: 'a' }, t.artist || '')),
    h('div', { class: 'acts' },
      act('nextup', 'Play next', () => enqueue(t, true)),
      act('plus', 'Add to queue', () => enqueue(t, false)),
      act('heart', 'Favourite', () => toggleFav(t))),
    h('span', { class: 'd' }, t.live ? 'LIVE' : t.duration ? fmt(t.duration) : ''));
  }
  function trackList(tracks) { return h('div', { class: 'card tracks' }, tracks.map((t, i) => row(t, tracks, i))); }
  function markRows() {
    const id = queue.current()?.id;
    document.querySelectorAll('#view .track').forEach((el) => el.classList.toggle('on', el.dataset.id === id));
  }
  function renderQueue() {
    const upcoming = queue.order.slice(queue.order.indexOf(queue.index) + 1).slice(0, 60);
    $('#queueCount').textContent = queue.items.length ? `${queue.order.indexOf(queue.index) + 1} / ${queue.items.length}` : '';
    $('#queue').replaceChildren(...upcoming.map((i) => {
      const t = queue.items[i];
      return h('div', { class: 'track', tabindex: '0', onclick: () => engine && engine.playIndex(i, engine.playing ? 1.5 : 0) },
        h('img', { src: t.thumb || undefined, loading: 'lazy', alt: '' }),
        h('div', {}, h('b', {}, t.title), h('span', { class: 'a' }, t.artist || '')),
        h('div', { class: 'acts' }, h('button', {
          class: 'icon', title: 'Remove',
          onclick: (e) => { e.stopPropagation(); queue.remove(i); if (engine) engine.cued = null; renderQueue(); saveSession(); },
        }, icon('x'))));
    }));
  }

  // ---------- views ----------
  const NAV = [
    ['home', 'Home', 'home'], ['library', 'My Library', 'library'], ['liked', 'Liked', 'like'],
    ['favorites', 'Favourites', 'heart'], ['recents', 'Recent', 'clock'],
    ['walls', 'Wallpapers', 'image'], ['settings', 'Settings', 'gear'],
  ];
  const MOODS = [
    ['Tamil Hits', 'tamil hit songs', '#12a594', '#2b6cb0'], ['Melody', 'tamil melody songs', '#7b6cf6', '#c86dd7'],
    ['A.R. Rahman', 'ar rahman tamil hits', '#ff7a59', '#ffb347'], ['Ilaiyaraaja', 'ilaiyaraaja melody hits', '#3f9b5b', '#9bd06a'],
    ['Anirudh', 'anirudh latest tamil songs', '#e0457b', '#7b3fe4'], ['Kuthu', 'tamil kuthu songs', '#d9480f', '#f59f00'],
    ['Lo-fi', 'tamil lofi songs', '#364fc7', '#15aabf'], ['English Pop', 'english pop hits', '#0b7285', '#51cf66'],
  ];

  function nav() {
    $('#nav').replaceChildren(...NAV.map(([view, label, ic]) => h('button', {
      class: current.view === view ? 'on' : '', onclick: () => show({ view }),
    }, icon(ic), label)));
  }
  function paintAccount() {
    const el = $('#account');
    if (!account.signedIn) { el.replaceChildren(icon('gear'), 'Google sign in'); return; }
    el.replaceChildren(profile?.avatar ? h('img', { src: profile.avatar, alt: '' }) : icon('heart'), profile?.name || 'Signed in');
  }
  const signInCard = () => h('div', { class: 'card hero' },
    h('div', {}, h('h2', { style: 'margin:0' }, 'Google-oda connect pannunga'), h('div', { class: 'sub' }, 'Unga playlists, liked songs, search ellam inga varum.')),
    h('button', { class: 'btn primary', onclick: () => show({ view: 'settings' }) }, account.hasClient ? 'Sign in' : 'Setup pannunga'));

  async function load(into, promise, render) {
    const mine = token;
    const spinner = h('p', { class: 'sub', style: 'padding:16px' }, 'Load aagudhu...');
    into.append(spinner);
    try {
      const data = await promise;
      if (mine === token) spinner.replaceWith(render(data));
    } catch (e) {
      if (mine !== token) return;
      spinner.textContent = e.message;
      if (e.code === 'signed_out') { account = await api.call('auth:status'); paintAccount(); }
    }
    markRows();
  }

  function listView(root, title, tracks) {
    root.append(
      h('div', { class: 'card hero' },
        h('div', {}, h('h1', {}, title), h('div', { class: 'sub' }, `${tracks.length} songs`)),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn primary', onclick: () => playList(tracks, 0, false) }, icon('play'), 'Play all'),
          h('button', { class: 'btn', onclick: () => playList(tracks, Math.floor(Math.random() * tracks.length), true) }, icon('shuffle'), 'Shuffle'))),
      tracks.length ? trackList(tracks) : h('p', { class: 'sub', style: 'padding:16px' }, 'Innum onnum illa.'));
  }

  const VIEWS = {
    home(root) {
      const hour = new Date().getHours();
      const greet = hour < 12 ? 'Kaalai vanakkam' : hour < 16 ? 'Madhiya vanakkam' : hour < 20 ? 'Maalai vanakkam' : 'Iravu vanakkam';
      root.append(h('div', { class: 'card hero' }, h('div', {},
        h('h1', {}, `${greet}${profile ? ', ' + profile.name : ''}`), h('div', { class: 'sub' }, 'Enna kekkalam?'))));
      if (!account.signedIn) root.append(h('h2', {}, 'Start'), signInCard());
      else {
        root.append(h('h2', {}, 'Mood'), h('div', { class: 'tiles' }, MOODS.map(([name, q, a, b]) => h('button', {
          class: 'tile', style: `background:linear-gradient(135deg, ${a}, ${b})`, onclick: () => show({ view: 'search', q, title: name }),
        }, name))));
        root.append(h('h2', {}, 'Trending music'));
        load(root, api.call('yt:trending', settings.region), (list) => trackList(list));
      }
      if (library.recents.length) {
        const r = library.recents.slice(0, 8);
        root.insertBefore(h('div', {}, h('h2', {}, 'Recently played'), h('div', { class: 'grid' }, r.map((t, i) => h('button', { class: 'item', onclick: () => playList(r, i) },
          h('img', { class: 'art', src: t.thumb || undefined, alt: '', loading: 'lazy' }), h('b', {}, t.title), h('span', {}, t.artist || ''))))), root.children[1] || null);
      }
    },
    search(root, v) {
      root.append(h('h1', {}, v.title || v.q));
      if (!account.signedIn) return root.append(signInCard());
      load(root, api.call('yt:search', v.q, settings.musicOnly), (list) => {
        const box = h('div', {});
        listView(box, v.title || v.q, list);
        root.querySelector('h1').remove();
        return box;
      });
    },
    library(root) {
      root.append(h('h1', {}, 'My Library'));
      if (!account.signedIn) return root.append(signInCard());
      load(root, api.call('yt:playlists'), (lists) => h('div', { class: 'grid', style: 'margin-top:14px' },
        h('button', { class: 'item', onclick: () => show({ view: 'liked' }) }, h('div', { class: 'art' }, icon('like')), h('b', {}, 'Liked videos'), h('span', {}, 'YouTube')),
        lists.map((p) => h('button', { class: 'item', onclick: () => show({ view: 'playlist', id: p.id, title: p.title }) },
          h('img', { class: 'art', src: p.thumb || undefined, alt: '', loading: 'lazy' }), h('b', {}, p.title), h('span', {}, `${p.count} videos`)))));
    },
    liked(root) {
      if (!account.signedIn) return root.append(h('h1', {}, 'Liked'), signInCard());
      load(root, api.call('yt:liked'), (all) => {
        const box = h('div', {});
        listView(box, 'Liked', settings.musicOnly ? all.filter((t) => t.category === '10') : all);
        return box;
      });
    },
    playlist(root, v) {
      load(root, api.call('yt:playlist', v.id), (list) => { const box = h('div', {}); listView(box, v.title, list); return box; });
    },
    favorites(root) { listView(root, 'Favourites', library.favorites); },
    recents(root) { listView(root, 'Recent', library.recents); },

    async walls(root) {
      const mine = token;
      const custom = await api.call('wall:list');
      if (mine !== token) return;
      const pick = (id) => { settings.wall = id; save(); applyWall(); show(current); };
      root.append(h('h1', {}, 'Wallpapers'),
        h('div', { class: 'card', style: 'margin:14px 0' },
          field('Wallpaper dim', 'Text theliva theriya', range(0, 75, settings.dim, (v) => { settings.dim = v; applyDim(); save(); })),
          field('Live motion', 'Wallpaper mellama nagarum (konjam GPU edukkum)', toggle(settings.motion, (on) => { settings.motion = on; document.body.classList.toggle('motion', on); save(); })),
          h('div', { class: 'field' }, h('div', {}, 'Unga own photos', h('small', {}, 'JPG, PNG, WEBP, GIF')),
            h('button', { class: 'btn', onclick: async () => { await api.call('wall:add'); show(current); } }, icon('plus'), 'Add'))));
      const grid = h('div', { class: 'walls' });
      for (const name of custom) {
        const id = 'user:' + name;
        grid.append(h('div', { class: 'wall' + (settings.wall === id ? ' on' : ''), tabindex: '0', onclick: () => pick(id) },
          h('img', { src: '/user-wall/' + encodeURIComponent(name), alt: '' }),
          h('button', {
            class: 'icon del', title: 'Delete',
            onclick: async (e) => {
              e.stopPropagation();
              await api.call('wall:remove', name);
              if (settings.wall === id) { settings.wall = 'teal'; save(); applyWall(); }
              show(current);
            },
          }, icon('x'))));
      }
      for (const w of AlaiWalls.list) {
        grid.append(h('button', { class: 'wall' + (settings.wall === w.id ? ' on' : ''), onclick: () => pick(w.id) },
          AlaiWalls.render(w.id, 340, 212), h('span', {}, w.name)));
      }
      root.append(grid);
    },

    settings(root) {
      const id = h('input', { class: 'text', placeholder: 'Client ID (....apps.googleusercontent.com)' });
      const secret = h('input', { class: 'text', placeholder: 'Client secret', type: 'password' });
      const fail = (e) => toast(e.message);
      const signIn = async () => {
        toast('Browser open aagudhu. Anga sign in pannunga.');
        try { account = await api.call('auth:signIn'); await loadProfile(); toast('Sign in aachu!'); show({ view: 'home' }); }
        catch (e) { toast(e.message); }
      };
      const acct = h('div', { class: 'card' });
      if (account.signedIn) {
        acct.append(field(profile?.name || 'Signed in', 'YouTube connect aagi irukku', h('button', {
          class: 'btn', onclick: async () => { account = await api.call('auth:signOut'); profile = null; paintAccount(); show(current); },
        }, 'Sign out')));
      } else {
        acct.append(
          h('p', { class: 'sub' }, 'Oru thadava setup (5-10 nimisham, free):'),
          h('ol', {},
            h('li', {}, h('a', { href: 'https://console.cloud.google.com/', target: '_blank', class: 'btn' }, 'Google Cloud Console'), ' open panni pudhu project create pannunga.'),
            h('li', {}, 'APIs & Services > Library > "YouTube Data API v3" > Enable.'),
            h('li', {}, 'Google Auth Platform > Branding: app name, unga email. Audience: External.'),
            h('li', {}, 'Audience > "Publish app" pannunga. Publish button work aagalana, Test users-la unga Gmail add pannunga (appo 7 naal-ku oru thadava sign in pannanum).'),
            h('li', {}, 'Clients > Create client > Application type "Desktop app" > create pannunavudane JSON download pannunga (secret apparam kaatadhu).'),
            h('li', {}, 'Keezha andha JSON-a import pannunga, apparam Sign in. "Google hasn\'t verified this app" vandha, unga own app thaan: Advanced > Continue.')),
          h('div', { class: 'row-btns', style: 'margin:12px 0' },
            h('button', { class: 'btn', onclick: async () => { try { account = await api.call('auth:importFile'); show(current); } catch (e) { fail(e); } } }, icon('plus'), 'JSON import'),
            h('button', { class: 'btn primary', disabled: !account.hasClient, onclick: signIn }, 'Sign in with Google'),
            h('button', { class: 'btn', onclick: () => api.call('auth:cancel') }, 'Cancel'),
            account.hasClient ? h('span', { class: 'sub' }, 'Client ready') : null),
          h('details', {}, h('summary', { class: 'sub' }, 'JSON illana ID / secret type pannunga'),
            h('div', { style: 'display:grid;gap:8px;margin-top:8px' }, id, secret,
              h('div', {}, h('button', { class: 'btn', onclick: async () => { try { account = await api.call('auth:setClient', id.value, secret.value); show(current); } catch (e) { fail(e); } } }, 'Save')))));
      }
      const fadeLabel = h('span', {}, `${settings.fade}s`);
      const region = h('select', { class: 'text', onchange: (e) => { settings.region = e.target.value; save(); } },
        [['IN', 'India'], ['LK', 'Sri Lanka'], ['SG', 'Singapore'], ['MY', 'Malaysia'], ['AE', 'UAE'], ['US', 'USA'], ['GB', 'UK']]
          .map(([v, n]) => h('option', { value: v, selected: settings.region === v }, n)));
      const themes = h('div', { class: 'seg' }, ['dark', 'light', 'system'].map((t) => h('button', {
        class: settings.theme === t ? 'on' : '', onclick: () => { settings.theme = t; save(); applyTheme(); show(current); },
      }, t)));
      root.append(h('h1', {}, 'Settings'), h('h2', {}, 'Google / YouTube'), acct,
        h('h2', {}, 'Song change'), h('div', { class: 'card' },
          field('Fade length', '0 = fade venaam', h('div', { class: 'row-btns' }, range(0, 12, settings.fade, (v) => {
            settings.fade = v; fadeLabel.textContent = `${v}s`; if (engine) engine.fadeSeconds = v; save();
          }), fadeLabel)),
          field('Muffle effect', 'Fade aagum bodhu sound "thoorathula" maadhiri. Sound problem vandha off pannunga.', toggle(settings.muffle, (on) => {
            settings.muffle = on; if (engine) { if (!on) { engine.onFilter(0, 22000, 0.1); engine.onFilter(1, 22000, 0.1); } engine.muffle = on; } save();
          }))),
        h('h2', {}, 'App'), h('div', { class: 'card' },
          field('Theme', 'Dark / Light / Windows setting', themes),
          field('Music only', 'Search and Liked-la music category mattum', toggle(settings.musicOnly, (on) => { settings.musicOnly = on; save(); })),
          field('Trending country', '', region)),
        h('p', { class: 'sub', style: 'margin-top:14px' }, 'Videos YouTube official player-la play aagum. Ads varalam. Sila videos-a owner block pannirundha app adha skip pannum.'));
    },
  };

  function field(title, sub, control) { return h('div', { class: 'field' }, h('div', {}, title, h('small', {}, sub)), control); }
  function toggle(on, change) {
    return h('button', { class: 'switch' + (on ? ' on' : ''), role: 'switch', 'aria-checked': String(on), onclick: (e) => {
      const now = e.currentTarget.classList.toggle('on');
      e.currentTarget.setAttribute('aria-checked', String(now));
      change(now);
    } });
  }
  function range(min, max, value, change) {
    const r = h('input', { type: 'range', min, max, value, oninput: () => { fill(r); change(+r.value); } });
    r.value = value;
    fill(r);
    return r;
  }

  function show(v) {
    const moved = v !== current;
    current = v;
    token += 1;
    const el = $('#view');
    const scroll = el.scrollTop;
    const root = h('div', { class: moved ? 'enter' : '' });
    el.replaceChildren(root);
    VIEWS[v.view](root, v);
    el.scrollTop = moved ? 0 : scroll;
    if (document.body.classList.contains('theater')) { document.body.classList.remove('theater'); syncStage(); }
    nav();
    markRows();
  }

  // ---------- look ----------
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  function applyTheme() {
    api.call('win:theme', settings.theme === 'system' ? null : settings.theme === 'dark').then(paintTheme);
    paintTheme();
  }
  function paintTheme() {
    const dark = settings.theme === 'system' ? media.matches : settings.theme === 'dark';
    document.body.dataset.theme = dark ? 'dark' : 'light';
    $('#themeBtn').replaceChildren(icon(dark ? 'sun' : 'moon'));
    api.call('win:symbols', dark ? '#e8fbf6' : '#10222a');
  }
  function applyDim() {
    const light = document.body.dataset.theme === 'light';
    $('#veil').style.background = light ? `rgba(244,248,251,${settings.dim / 110})` : `rgba(3,10,14,${settings.dim / 100})`;
  }
  let wallUrl = '';
  function applyWall() {
    const root = document.documentElement.style;
    const el = $('#wall');
    if (settings.wall.startsWith('user:')) {
      el.style.backgroundImage = `url("/user-wall/${encodeURIComponent(settings.wall.slice(5))}")`;
      root.setProperty('--accent', '#2ee6c8'); root.setProperty('--accent2', '#4aa8ff');
      return;
    }
    const w = AlaiWalls.list.find((x) => x.id === settings.wall) || AlaiWalls.list[0];
    root.setProperty('--accent', w.accent); root.setProperty('--accent2', w.accent2);
    AlaiWalls.render(w.id, 1920, 1200).toBlob((blob) => {
      URL.revokeObjectURL(wallUrl);
      wallUrl = URL.createObjectURL(blob);
      el.style.backgroundImage = `url("${wallUrl}")`;
    }, 'image/jpeg', 0.92);
  }

  function syncStage() {
    const r = $('#slot').getBoundingClientRect();
    Object.assign($('#stage').style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  }

  // ---------- links ----------
  function parseLink(text) {
    let url;
    try { url = new URL(text.trim()); } catch { return null; }
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    if (host !== 'youtube.com' && host !== 'youtu.be') return null;
    const video = host === 'youtu.be' ? url.pathname.slice(1) : url.searchParams.get('v') || (/^\/(shorts|live|embed)\/([\w-]{11})/.exec(url.pathname) || [])[2];
    return { video: /^[\w-]{11}$/.test(video || '') ? video : null, list: url.searchParams.get('list') };
  }
  async function submit(text) {
    text = text.trim();
    if (!text) return;
    const link = parseLink(text);
    if (!link) return show({ view: 'search', q: text });
    try {
      if (link.list && account.signedIn && !link.list.startsWith('RD')) return show({ view: 'playlist', id: link.list, title: 'Playlist' });
      if (!link.video) return toast('Indha link-la video illa. Playlist-ku sign in venum.');
      const [t] = account.signedIn ? await api.call('yt:videos', [link.video]) : [await api.call('yt:oembed', link.video)];
      if (!t) return toast('Indha video-va app-kulla play panna mudiyadhu.');
      playList([t]);
    } catch (e) { toast(e.message); }
  }

  async function loadProfile() {
    if (account.signedIn) {
      try { profile = await api.call('yt:me'); }
      catch (e) { toast(e.message); account = await api.call('auth:status'); }
    }
    paintAccount();
  }

  // ---------- wire up ----------
  function wire() {
    document.querySelectorAll('[data-icon]').forEach((el) => el.append(icon(el.dataset.icon)));
    $('#prev').append(icon('prev'));
    $('#next').append(icon('next'));
    $('#shuffle').append(icon('shuffle'));
    $('#like').append(icon('like'));
    $('#theater').append(icon('expand'));
    $('#mini').append(icon('mini'));
    paintPlay();

    $('#search').addEventListener('submit', (e) => { e.preventDefault(); submit($('#q').value); $('#q').blur(); });
    $('#account').addEventListener('click', () => show({ view: 'settings' }));
    $('#play').addEventListener('click', () => { if (engine) { engine.toggle(); paintPlay(); } });
    $('#next').addEventListener('click', () => engine && engine.next());
    $('#prev').addEventListener('click', () => engine && engine.prev());
    $('#shuffle').addEventListener('click', () => {
      queue.setShuffle(!queue.shuffle); settings.shuffle = queue.shuffle; if (engine) engine.cued = null;
      save(); paintToggles(); renderQueue();
    });
    $('#repeat').addEventListener('click', () => {
      queue.repeat = { off: 'all', all: 'one', one: 'off' }[queue.repeat]; settings.repeat = queue.repeat;
      if (engine) engine.cued = null;
      save(); paintToggles(); toast(`Repeat: ${queue.repeat}`);
    });
    $('#fav').addEventListener('click', () => toggleFav(queue.current()));
    $('#like').addEventListener('click', async () => {
      const t = queue.current();
      if (!t) return;
      if (!account.signedIn) return toast('YouTube-la like panna sign in pannunga.');
      try { await api.call('yt:rate', t.id, 'like'); $('#like').classList.add('on'); toast('YouTube-la like pannachu'); }
      catch (e) { toast(e.message); }
    });
    $('#seek').addEventListener('input', () => {
      seeking = true;
      fill($('#seek'));
      $('#cur').textContent = fmt(($('#seek').value / 1000) * (engine?.deck.duration() || 0));
    });
    $('#seek').addEventListener('change', () => {
      seeking = false;
      if (engine && engine.loaded) engine.seek(($('#seek').value / 1000) * engine.deck.duration());
    });
    $('#vol').value = settings.volume;
    fill($('#vol'));
    $('#vol').addEventListener('input', () => {
      settings.volume = +$('#vol').value; fill($('#vol'));
      if (engine) engine.setVolume(settings.volume);
      save();
    });
    $('#themeBtn').addEventListener('click', () => {
      settings.theme = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
      save(); applyTheme(); applyDim();
      if (current.view === 'settings') show(current);
    });
    $('#theater').addEventListener('click', () => { document.body.classList.toggle('theater'); syncStage(); });
    $('#mini').addEventListener('click', async () => {
      const on = !document.body.classList.contains('mini');
      document.body.classList.remove('theater');
      document.body.classList.toggle('mini', on);
      await api.call('win:mini', on);
      syncStage();
    });
    media.addEventListener('change', () => { paintTheme(); applyDim(); });
    new ResizeObserver(syncStage).observe($('#slot'));
    window.addEventListener('resize', syncStage);

    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.key.toLowerCase() === 'f') { e.preventDefault(); $('#q').focus(); return; }
      if (/INPUT|SELECT|BUTTON|SUMMARY/.test(e.target.tagName)) return;
      if (e.code === 'Space') { e.preventDefault(); $('#play').click(); }
      if (e.ctrlKey && e.key === 'ArrowRight') $('#next').click();
      if (e.ctrlKey && e.key === 'ArrowLeft') $('#prev').click();
    });
    api.onMedia((cmd) => $({ toggle: '#play', next: '#next', prev: '#prev' }[cmd]).click());
    window.addEventListener('beforeunload', saveSession);
  }

  async function init() {
    const state = await api.call('state:get');
    Object.assign(settings, state.settings);
    if (!settings.fixV2) { settings.muffle = false; settings.fixV2 = true; save(); } // muffle AudioContext could stall playback
    library = { favorites: [], recents: [], ...state.library };
    account = state.auth;
    queue.shuffle = settings.shuffle;
    queue.repeat = settings.repeat;
    wire();
    applyTheme();
    applyDim();
    applyWall();
    document.body.classList.toggle('motion', settings.motion);
    const session = state.session || {};
    if (session.items?.length) queue.set(session.items, session.index);
    paintToggles();
    renderQueue();
    show({ view: 'home' });
    syncStage();
    loadProfile().then(() => { if (current.view === 'home') show({ view: 'home' }); });

    const boot = async () => {
      try {
        await startPlayers();
        if (pending) { pending = null; engine.playIndex(queue.index); }
        else if (queue.current()) engine.cueCurrent(session.time || 0);
      } catch {
        toast('YouTube connect aagala. Internet check pannunga; 10s-la marubadiyum try pannum.');
        setTimeout(boot, 10000);
      }
    };
    boot();
  }

  init();
})();
