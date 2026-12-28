'use strict';
const fs = require('fs');
const path = require('path');

class Store {
  constructor(file) {
    this.file = file;
    this.timer = null;
    this.data = {};
    for (const f of [file, file + '.bak']) {
      try { this.data = JSON.parse(fs.readFileSync(f, 'utf8')); break; } catch { /* first run or damaged */ }
    }
  }
  get(key, fallback) { return this.data[key] === undefined ? fallback : this.data[key]; }
  set(key, value) {
    this.data[key] = value;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 400);
  }
  flush() {
    clearTimeout(this.timer);
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.bak');
      fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.data));
      fs.renameSync(this.file + '.tmp', this.file);
    } catch (e) { console.error('save failed', e.message); }
  }
}
module.exports = Store;
