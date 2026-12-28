'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const CHANNELS = [
  'state:get', 'state:set',
  'auth:importFile', 'auth:setClient', 'auth:signIn', 'auth:cancel', 'auth:signOut', 'auth:status',
  'yt:me', 'yt:playlists', 'yt:liked', 'yt:playlist', 'yt:search', 'yt:trending', 'yt:videos', 'yt:oembed', 'yt:rate',
  'audio:muffle', 'wall:add', 'wall:list', 'wall:remove', 'win:theme', 'win:symbols', 'win:mini',
];

contextBridge.exposeInMainWorld('alai', {
  async call(channel, ...args) {
    if (!CHANNELS.includes(channel)) throw new Error('unknown channel');
    const r = await ipcRenderer.invoke(channel, ...args);
    if (r.ok) return r.data;
    const e = new Error(r.error);
    e.code = r.code;
    throw e;
  },
  onMedia(fn) { ipcRenderer.on('media', (_e, cmd) => fn(cmd)); },
});
