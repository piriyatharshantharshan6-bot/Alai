// Queue + two-deck crossfade engine. No DOM here, so it can be tested in Node.
(function (root) {
  'use strict';

  class Queue {
    constructor(random = Math.random) {
      this.items = []; this.index = -1; this.shuffle = false; this.repeat = 'all';
      this.order = []; this.random = random;
    }
    set(items, start = 0) {
      this.items = items.slice();
      this.index = this.items.length ? Math.min(Math.max(start, 0), this.items.length - 1) : -1;
      this.reorder();
    }
    reorder() {
      this.order = this.items.map((_, i) => i);
      if (!this.shuffle) return;
      for (let i = this.order.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [this.order[i], this.order[j]] = [this.order[j], this.order[i]];
      }
      const at = this.order.indexOf(this.index);
      if (at > 0) { this.order.splice(at, 1); this.order.unshift(this.index); }
    }
    setShuffle(on) { this.shuffle = !!on; this.reorder(); }
    current() { return this.items[this.index] || null; }
    step(dir, manual) {
      if (this.index < 0) return -1;
      if (!manual && this.repeat === 'one') return this.index;
      const pos = this.order.indexOf(this.index) + dir;
      if (pos >= 0 && pos < this.order.length) return this.order[pos];
      if (this.repeat === 'off' && !manual) return -1;
      return this.order[(pos + this.order.length) % this.order.length];
    }
    peekNext() { const i = this.step(1, false); return i < 0 ? null : this.items[i]; }
    go(i) { if (i >= 0 && i < this.items.length) this.index = i; return this.current(); }
    add(track, next) {
      if (this.index < 0) { this.set([track]); return; }
      if (next) {
        const pos = this.order.indexOf(this.index);
        this.items.splice(this.index + 1, 0, track);
        this.order = this.order.map((i) => (i > this.index ? i + 1 : i));
        this.order.splice(pos + 1, 0, this.index + 1);
      } else {
        this.items.push(track);
        this.order.push(this.items.length - 1);
      }
    }
    remove(i) {
      if (i === this.index || i < 0 || i >= this.items.length) return;
      this.items.splice(i, 1);
      this.order = this.order.filter((x) => x !== i).map((x) => (x > i ? x - 1 : x));
      if (i < this.index) this.index -= 1;
    }
  }

  const OPEN = 22000, CLOSED = 450;

  // deck: load(id), cue(id, startAt), play(), pause(), stop(), seek(s),
  //       setVolume(0..100), time(), duration(), state(), videoId()
  class Engine {
    constructor({ decks, queue, onChange = () => {}, onFilter = () => {}, onFail = () => {} }) {
      this.decks = decks; this.queue = queue;
      this.onChange = onChange; this.onFilter = onFilter; this.onFail = onFail;
      this.active = 0; this.fade = null; this.playing = false;
      this.volume = 80; this.fadeSeconds = 6; this.muffle = true;
      this.errors = 0; this.cued = null; this.loaded = false; this.loadingFor = 0;
      this.playedFor = 0; this.stallFor = 0; this.lastTime = -1; this.recoveries = 0; this.lastEndedAt = 0; this.skipTimer = null;
    }
    get deck() { return this.decks[this.active]; }
    get other() { return this.decks[1 - this.active]; }

    setVolume(v) {
      this.volume = Math.max(0, Math.min(100, v));
      if (this.fade) this.applyFade(); else this.deck.setVolume(this.volume);
    }
    applyFade() {
      const p = Math.min(1, this.fade.progress);
      this.decks[this.fade.from].setVolume(Math.round(this.volume * Math.cos(p * Math.PI / 2)));
      this.decks[this.fade.to].setVolume(Math.round(this.volume * Math.sin(p * Math.PI / 2)));
    }

    // Start queue item `index`; fadeSeconds > 0 blends from the current song.
    playIndex(index, fadeSeconds = 0) {
      if (this.fade) this.finishFade();
      const track = this.queue.go(index);
      if (!track) return;
      this.cued = null;
      this.loadingFor = 0; this.playedFor = 0; this.stallFor = 0; this.lastTime = -1; this.recoveries = 0;
      const blend = fadeSeconds > 0 && this.loaded && this.playing && this.deck.state() === 'playing';
      if (blend) {
        const from = this.active, to = 1 - this.active;
        this.active = to;
        this.fade = { from, to, progress: 0, seconds: fadeSeconds, waited: 0, started: false };
        this.decks[to].setVolume(0);
        this.decks[to].load(track.id);
      } else {
        this.other.stop();
        this.filter(this.active, OPEN, 0.05);
        this.deck.setVolume(this.volume);
        this.deck.load(track.id);
      }
      this.loaded = true;
      this.playing = true;
      this.onChange(track);
    }

    // Show a restored session without starting sound.
    cueCurrent(startAt = 0) {
      const t = this.queue.current();
      if (!t) return;
      this.deck.setVolume(this.volume);
      this.deck.cue(t.id, startAt);
      this.loaded = true;
      this.playing = false;
      this.onChange(t);
    }

    finishFade() {
      if (!this.fade) return;
      const { from, to } = this.fade;
      this.fade = null;
      this.decks[from].stop();
      this.decks[to].setVolume(this.volume);
      this.filter(from, OPEN, 0.05);
      this.filter(to, OPEN, 0.3);
    }

    // `start` forces the ramp to begin at that frequency.
    filter(deck, hz, seconds, start) { if (this.muffle) this.onFilter(deck, hz, seconds, start); else if (hz >= OPEN) this.onFilter(deck, hz, seconds); }

    toggle() {
      if (!this.queue.current()) return;
      if (!this.loaded) return this.playIndex(this.queue.index);
      this.playing = !this.playing;
      const method = this.playing ? 'play' : 'pause';
      this.deck[method]();
      if (this.fade) this.decks[this.fade.from][method]();
    }

    next() {
      const i = this.queue.step(1, true);
      if (i >= 0) this.playIndex(i, Math.min(1.5, this.fadeSeconds));
    }
    prev() {
      if (this.loaded && !this.fade && this.deck.time() > 4) return this.seek(0);
      const i = this.queue.step(-1, true);
      if (i >= 0) this.playIndex(i, Math.min(1.5, this.fadeSeconds));
    }
    seek(s) {
      this.finishFade();
      this.cued = null;
      this.deck.seek(s);
    }

    autoNext(fadeSeconds) {
      const i = this.queue.step(1, false);
      if (i < 0) { this.finishFade(); this.playing = false; this.onChange(this.queue.current()); return; }
      this.playIndex(i, fadeSeconds);
    }

    // True when the player reports a length unlike the song's own: an advert.
    isAd(deck, track) {
      const d = deck.duration();
      return !!(track && track.duration && d > 0 && Math.abs(d - track.duration) > 5);
    }

    ended(deckIndex, videoId) {
      const t = this.queue.current();
      if (deckIndex !== this.active || !t || (videoId && videoId !== t.id)) return;
      const now = Date.now();
      if (now - this.lastEndedAt < 3000) return; // double-fire guard
      // Premature 'ended' (stall/ad glitch) far from the real end: recover, don't skip.
      const d = this.deck.duration(), at = this.deck.time();
      if (!this.isAd(this.deck, t) && d > 30 && at > 0 && d - at > 15 && this.recoveries < 2) {
        this.recoveries += 1; this.deck.seek(at); this.deck.play(); return;
      }
      this.lastEndedAt = now;
      this.autoNext(0);
    }

    failed(deckIndex, code) {
      if (deckIndex !== this.active) return;
      const track = this.queue.current();
      this.onFail(track, code);
      this.errors += 1;
      if (this.fade) this.finishFade();
      if (this.errors >= 5 || this.queue.items.length < 2) { this.playing = false; return; }
      // Back off instead of rapid-fire skipping through the queue.
      const delay = Math.min(8000, (this.skipBaseMs === undefined ? 1000 : this.skipBaseMs) * this.errors);
      clearTimeout(this.skipTimer);
      const go = () => { const i = this.queue.step(1, true); if (i >= 0 && this.playing) this.playIndex(i, 0); };
      if (delay <= 0) go(); else this.skipTimer = setTimeout(go, delay);
    }

    // Called about 10 times a second with the elapsed time in seconds.
    tick(dt) {
      if (!this.playing || !this.loaded) return;
      const track = this.queue.current();
      if (!track) return;
      const deck = this.deck;
      const state = deck.state();
      const same = !deck.videoId() || deck.videoId() === track.id;
      if (state === 'playing' && same) {
        this.playedFor += dt;
        if (this.playedFor > 30) this.errors = 0;
        const at = deck.time();
        if (this.lastTime >= 0 && Math.abs(at - this.lastTime) < 0.05 && !track.live) this.stallFor += dt;
        else this.stallFor = 0;
        this.lastTime = at;
      } else if (state === 'buffering' && same && this.playedFor > 2) {
        this.stallFor += dt;
      }
      // Stuck (buffering / frozen clock): nudge playback, don't skip the song.
      if (this.stallFor > 12 && same && !this.fade) {
        this.stallFor = 0;
        if (this.recoveries < 3) {
          this.recoveries += 1;
          const at = deck.time();
          if (at > 1) deck.seek(at);
          deck.play();
        } else { this.recoveries = 0; this.failed(this.active, 'timeout'); }
        return;
      }

      // A song that never starts (no error event) is skipped after 20 s.
      if (state === 'unstarted') {
        this.loadingFor += dt;
        if (this.loadingFor > 20) { this.loadingFor = 0; this.failed(this.active, 'timeout'); return; }
      } else this.loadingFor = 0;

      if (this.fade) {
        const f = this.fade;
        const out = this.decks[f.from];
        const inReady = state === 'playing' && same;
        // Never blend over an advert: cut straight to it at normal volume.
        if (inReady && this.isAd(deck, track)) { this.finishFade(); return; }
        const outGone = out.state() === 'ended';
        if (inReady && !f.started) {
          f.started = true;
          this.filter(f.to, OPEN, f.seconds, CLOSED);
          this.filter(f.from, CLOSED, f.seconds * (1 - f.progress));
        }
        if (inReady || outGone) {
          f.progress += dt / f.seconds;
          this.applyFade();
          if (f.progress >= 1) this.finishFade();
        } else {
          f.waited += dt;
          if (f.waited > 12) this.finishFade();
        }
        return;
      }

      if (state !== 'playing' || !same || track.live || this.isAd(deck, track)) return;
      const duration = deck.duration();
      if (!(duration > 0)) return;
      const left = duration - deck.time();
      const fade = Math.min(this.fadeSeconds, duration / 4);
      if (fade <= 0) return;
      const next = this.queue.peekNext();
      if (!next) return;
      if (left <= fade + 4 && left > fade + 1 && this.cued !== next.id) {
        this.other.cue(next.id, 0);
        this.cued = next.id;
      }
      if (left <= fade + 0.2) this.autoNext(Math.max(1, left - 0.2));
    }
  }

  const api = { Queue, Engine, OPEN, CLOSED };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AlaiEngine = api;
})(this);
