// Wallpapers are painted in code, so they stay sharp at any size.
(function () {
  'use strict';

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function sky(c, w, h, stops) {
    const g = c.createLinearGradient(0, 0, 0, h);
    stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }
  function glow(c, x, y, r, color, alpha = 1) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color); g.addColorStop(1, color + '00');
    c.globalAlpha = alpha; c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2); c.globalAlpha = 1;
  }
  function dots(c, w, h, r, n, color, maxR, maxY = 1) {
    c.fillStyle = color;
    for (let i = 0; i < n; i++) {
      c.globalAlpha = 0.25 + r() * 0.75;
      c.beginPath(); c.arc(r() * w, r() * h * maxY, r() * maxR * w / 1600 + 0.3, 0, 7); c.fill();
    }
    c.globalAlpha = 1;
  }
  function ridge(c, w, h, r, base, rough, color) {
    const pts = [base + (r() - 0.5) * rough, base + (r() - 0.5) * rough];
    let p = pts, amp = rough;
    for (let k = 0; k < 7; k++) {
      const next = [];
      for (let i = 0; i < p.length - 1; i++) next.push(p[i], (p[i] + p[i + 1]) / 2 + (r() - 0.5) * amp);
      next.push(p[p.length - 1]); p = next; amp *= 0.55;
    }
    c.fillStyle = color; c.beginPath(); c.moveTo(0, h);
    p.forEach((y, i) => c.lineTo((i / (p.length - 1)) * w, y * h));
    c.lineTo(w, h); c.fill();
  }
  function ribbon(c, w, h, y, amp, phase, color, width, alpha) {
    c.save(); c.globalAlpha = alpha; c.strokeStyle = color; c.lineWidth = width * h;
    c.shadowColor = color; c.shadowBlur = width * h * 1.6; c.beginPath();
    for (let i = 0; i <= 60; i++) {
      const x = (i / 60) * w;
      const yy = h * (y + Math.sin(i / 9 + phase) * amp + Math.sin(i / 4 + phase * 2) * amp * 0.3);
      if (i) c.lineTo(x, yy); else c.moveTo(x, yy);
    }
    c.stroke(); c.restore();
  }

  const mesh = (base, colors) => (c, w, h, r) => {
    c.fillStyle = base; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 11; i++) glow(c, r() * w, r() * h, (0.25 + r() * 0.35) * w, colors[i % colors.length], 0.8);
  };
  const aurora = (bg, colors) => (c, w, h, r) => {
    sky(c, w, h, bg); dots(c, w, h, r, 220, '#ffffff', 1.6, 0.7);
    colors.forEach((col, i) => {
      ribbon(c, w, h, 0.22 + i * 0.1, 0.07, i * 2.1, col, 0.09, 0.2);
      ribbon(c, w, h, 0.25 + i * 0.1, 0.07, i * 2.1, col, 0.012, 0.55);
    });
    ridge(c, w, h, r, 0.82, 0.2, '#06141a'); ridge(c, w, h, r, 0.92, 0.12, '#03090d');
  };
  const mountains = (bg, sun, layers) => (c, w, h, r) => {
    sky(c, w, h, bg);
    glow(c, w * 0.7, h * 0.36, h * 0.45, sun, 0.8);
    c.fillStyle = sun; c.beginPath(); c.arc(w * 0.7, h * 0.36, h * 0.07, 0, 7); c.fill();
    layers.forEach((col, i) => ridge(c, w, h, r, 0.52 + i * 0.13, 0.32 - i * 0.05, col));
  };
  const space = (bg, clouds) => (c, w, h, r) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      const t = r();
      glow(c, w * (t + (r() - 0.5) * 0.3), h * (0.85 - t * 0.7 + (r() - 0.5) * 0.3), h * (0.12 + r() * 0.3), clouds[i % clouds.length], 0.28);
    }
    dots(c, w, h, r, 750, '#ffffff', 1.7);
    for (let i = 0; i < 9; i++) glow(c, r() * w, r() * h, h * 0.018, '#ffffff', 0.9);
  };
  const bokeh = (bg, colors) => (c, w, h, r) => {
    sky(c, w, h, bg);
    for (let i = 0; i < 70; i++) {
      const x = r() * w, y = r() * h, rad = (0.015 + r() * r() * 0.11) * h, col = colors[i % colors.length];
      glow(c, x, y, rad * 1.8, col, 0.22);
      c.globalAlpha = 0.08 + r() * 0.2; c.fillStyle = col;
      c.beginPath(); c.arc(x, y, rad, 0, 7); c.fill(); c.globalAlpha = 1;
    }
  };
  const waves = (bg, colors) => (c, w, h) => {
    sky(c, w, h, bg);
    colors.forEach((col, i) => {
      c.fillStyle = col; c.beginPath(); c.moveTo(0, h);
      for (let x = 0; x <= 80; x++) {
        const y = 0.45 + i * 0.11 + Math.sin(x / (11 - i) + i * 1.7) * 0.05 + Math.sin(x / 5 + i) * 0.012;
        c.lineTo((x / 80) * w, y * h);
      }
      c.lineTo(w, h); c.fill();
    });
  };
  const synth = (bg, sunTop, sunBottom, line) => (c, w, h, r) => {
    sky(c, w, h, bg); dots(c, w, h, r, 160, '#ffffff', 1.5, 0.5);
    const hz = h * 0.62, rad = h * 0.23;
    const g = c.createLinearGradient(0, hz - rad * 2, 0, hz);
    g.addColorStop(0, sunTop); g.addColorStop(1, sunBottom);
    glow(c, w / 2, hz - rad * 0.7, rad * 2.2, sunBottom, 0.35);
    c.save(); c.beginPath();
    let y = hz - rad * 2;
    for (let i = 0; i < 13; i++) { const band = rad * 0.19; c.rect(0, y, w, band - (i > 5 ? (i - 5) * rad * 0.014 : 0)); y += band; }
    c.clip(); c.fillStyle = g; c.beginPath(); c.arc(w / 2, hz - rad * 0.7, rad, 0, 7); c.fill(); c.restore();
    c.fillStyle = '#0c0620'; c.fillRect(0, hz, w, h - hz);
    c.strokeStyle = line; c.lineWidth = Math.max(1, h / 700); c.globalAlpha = 0.7;
    for (let i = -16; i <= 16; i++) { c.beginPath(); c.moveTo(w / 2 + i * w * 0.012, hz); c.lineTo(w / 2 + i * w * 0.14, h); c.stroke(); }
    for (let i = 0; i < 12; i++) { const yy = hz + (h - hz) * Math.pow(i / 11, 2); c.beginPath(); c.moveTo(0, yy); c.lineTo(w, yy); c.stroke(); }
    c.globalAlpha = 1;
  };
  const petals = (bg, colors) => (c, w, h, r) => {
    sky(c, w, h, bg); glow(c, w * 0.2, h * 0.2, h * 0.6, '#ffffff', 0.35);
    for (let i = 0; i < 150; i++) {
      c.save(); c.translate(r() * w, r() * h); c.rotate(r() * 7);
      const s = (0.006 + r() * r() * 0.026) * h;
      c.globalAlpha = 0.35 + r() * 0.6; c.fillStyle = colors[i % colors.length];
      c.beginPath(); c.moveTo(0, -s); c.bezierCurveTo(s * 1.3, -s, s, s, 0, s * 1.2); c.bezierCurveTo(-s, s, -s * 1.3, -s, 0, -s); c.fill();
      c.restore();
    }
  };
  const city = (bg, windows) => (c, w, h, r) => {
    sky(c, w, h, bg); glow(c, w * 0.8, h * 0.18, h * 0.3, '#cfe3ff', 0.5);
    for (let layer = 0; layer < 2; layer++) {
      let x = 0;
      while (x < w) {
        const bw = w * (0.03 + r() * 0.05), bh = h * (0.14 + r() * (layer ? 0.24 : 0.4));
        c.fillStyle = layer ? '#070b17' : '#141a33'; c.fillRect(x, h - bh, bw, bh);
        for (let yy = h - bh + 10; yy < h - 8; yy += h * 0.022) {
          for (let xx = x + 6; xx < x + bw - 6; xx += w * 0.008) {
            if (r() < 0.14) { c.fillStyle = windows[Math.floor(r() * windows.length)]; c.globalAlpha = layer ? 0.9 : 0.5; c.fillRect(xx, yy, w * 0.0032, h * 0.009); c.globalAlpha = 1; }
          }
        }
        x += bw + 2;
      }
    }
    c.strokeStyle = '#a9c8ff'; c.lineWidth = 1; c.globalAlpha = 0.2;
    for (let i = 0; i < 420; i++) { const x = r() * w, y = r() * h; c.beginPath(); c.moveTo(x, y); c.lineTo(x - h * 0.006, y + h * 0.03); c.stroke(); }
    c.globalAlpha = 1;
  };
  const fireflies = (c, w, h, r) => {
    sky(c, w, h, ['#08231f', '#0d3a2b', '#04120f']);
    ridge(c, w, h, r, 0.55, 0.25, '#0a2b22');
    for (let layer = 0; layer < 2; layer++) {
      c.fillStyle = layer ? '#03100c' : '#072019';
      for (let i = 0; i < 26; i++) {
        const x = r() * w, base = h * (0.82 + layer * 0.2), th = h * (0.2 + r() * 0.3), tw = th * 0.22;
        for (let k = 0; k < 4; k++) { c.beginPath(); c.moveTo(x, base - th + k * th * 0.17); c.lineTo(x - tw * (0.5 + k * 0.25), base - th * 0.55 + k * th * 0.17); c.lineTo(x + tw * (0.5 + k * 0.25), base - th * 0.55 + k * th * 0.17); c.fill(); }
        c.fillRect(x - tw * 0.06, base - th * 0.2, tw * 0.12, h);
      }
    }
    for (let i = 0; i < 75; i++) { const x = r() * w, y = h * (0.35 + r() * 0.6); glow(c, x, y, h * 0.018, '#d6ff7a', 0.6); c.fillStyle = '#f4ffd0'; c.fillRect(x, y, 2, 2); }
  };

  // [id, name, accent, accent2, painter]
  const LIST = [
    ['teal', 'Deep Teal', '#2ee6c8', '#4aa8ff', mesh('#0b1f24', ['#12696a', '#0d4250', '#1c8f7d', '#14283a'])],
    ['lime', 'Lime Flow', '#9bf06a', '#2ee6c8', mesh('#07110b', ['#2f7d1f', '#0f3b22', '#7fbf2a', '#062015'])],
    ['frost', 'Frosted Blue', '#5b8cff', '#6fe7ff', mesh('#1a2233', ['#6f8fb8', '#2c3c5e', '#b9cbe0', '#10151f'])],
    ['pearl', 'Liquid Pearl', '#8b6cf6', '#35d0c0', mesh('#e8dcd3', ['#f6cdb8', '#c9b8ff', '#a8e6e0', '#f5efe8'])],
    ['holo', 'Holographic', '#ff7ac8', '#7be7ff', mesh('#20163c', ['#ff7ac8', '#7b6cf6', '#35d0e0', '#ffb37a'])],
    ['aurora', 'Aurora', '#56f0b0', '#8a7dff', aurora(['#050d22', '#0a2435', '#0b2b30'], ['#3dffa8', '#35c8ff', '#9b6bff'])],
    ['rose-aurora', 'Rose Aurora', '#ff8fb8', '#ffc37a', aurora(['#140a24', '#2a1236', '#31152c'], ['#ff5fa2', '#ffa45f', '#8d6bff'])],
    ['dusk', 'Mountain Dusk', '#ffa45f', '#ff6f91', mountains(['#2b1d4e', '#c2587a', '#ffb37a'], '#ffe0a8', ['#8a4a78', '#5b3163', '#33204a', '#170f2a'])],
    ['mist', 'Morning Mist', '#3fbfa8', '#5b8cff', mountains(['#bfe3ea', '#e8f3ef', '#fdf0df'], '#fff6d6', ['#a9cdd0', '#7aa9ad', '#4c7d84', '#2b535c'])],
    ['moon', 'Moon Valley', '#9ec5ff', '#b59bff', mountains(['#050a1c', '#15264a', '#35507a'], '#dfeaff', ['#2b4168', '#1c2c4c', '#101a31', '#080d1a'])],
    ['desert', 'Golden Dunes', '#ffc04d', '#ff7a59', mountains(['#ff9a5a', '#ffd08a', '#fff0c8'], '#fff8e0', ['#e8a15c', '#c77a3f', '#9a552c', '#5c2f1c'])],
    ['nebula', 'Nebula', '#c28bff', '#5fd8ff', space('#05030f', ['#5b2bd6', '#d63b9a', '#1d7bd6'])],
    ['galaxy', 'Teal Galaxy', '#2ee6c8', '#ffb06a', space('#020b0f', ['#0f8f8a', '#14507a', '#c96a3a'])],
    ['bokeh', 'City Bokeh', '#ffb86a', '#ff6fae', bokeh(['#160d22', '#2a1530', '#0d0a16'], ['#ffb86a', '#ff6fae', '#7ad7ff', '#ffe08a'])],
    ['mintbokeh', 'Mint Bokeh', '#66f0c8', '#9bf06a', bokeh(['#06201e', '#0a332d', '#041310'], ['#66f0c8', '#9bf06a', '#4ac7ff'])],
    ['ocean', 'Ocean Waves', '#4fd6ff', '#56f0c8', waves(['#06213a', '#0e5a7a', '#66c7c9'], ['#1c8fa8', '#146f91', '#0f5277', '#0b3a5c', '#07243e'])],
    ['coral', 'Coral Waves', '#ff7a59', '#ffb37a', waves(['#2a1433', '#8a3a5c', '#ffb08a'], ['#e8776a', '#bd5668', '#8d3d62', '#5e2a55', '#341a42'])],
    ['synth', 'Retro Sunset', '#ff5fd0', '#ffb347', synth(['#14062e', '#3a1055', '#a23a7a'], '#ffe36a', '#ff3f9a', '#ff5fd0')],
    ['neon', 'Neon Grid', '#35e8ff', '#8a7dff', synth(['#020616', '#0a1a3a', '#134a6a'], '#bffcff', '#3a7bff', '#35e8ff')],
    ['sakura', 'Sakura', '#ff6fa5', '#b58cff', petals(['#ffdbe8', '#f6c7dc', '#d9c6f0'], ['#ff8fb4', '#ffffff', '#f06a9c', '#ffc2d8'])],
    ['autumn', 'Autumn Leaves', '#ff9d42', '#ffcf5c', petals(['#2a140d', '#4a2212', '#1d0d09'], ['#e8622a', '#ffb13d', '#b8341f', '#d98b2b'])],
    ['rain', 'Rainy City', '#7ab8ff', '#ffd27a', city(['#0a1230', '#23305c', '#4a4f7a'], ['#ffd27a', '#ffe9b0', '#7ad7ff'])],
    ['night', 'Neon City', '#ff6fd8', '#5ff0ff', city(['#12051f', '#35104a', '#7a2a6a'], ['#ff6fd8', '#5ff0ff', '#ffe27a'])],
    ['forest', 'Fireflies', '#c8f56a', '#3fe0a0', fireflies],
  ].map(([id, name, accent, accent2, paint], i) => ({ id, name, accent, accent2, paint, seed: 11 + i * 97 }));

  function render(id, width, height) {
    const wall = LIST.find((x) => x.id === id) || LIST[0];
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    wall.paint(canvas.getContext('2d'), width, height, rng(wall.seed));
    return canvas;
  }

  window.AlaiWalls = { list: LIST, render };
})();
