// Brücke zwischen App-Oberfläche (shell/) und Hauptprozess: nur diese Befehle, kein Node in der Oberfläche.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const EVENTS = ['state', 'panel', 'nav', 'loading', 'feed', 'drawer', 'notice'];
contextBridge.exposeInMainWorld('ayvo', {
  on: (ch, fn) => { if (EVENTS.includes(ch)) ipcRenderer.on(ch, (_, ...a) => fn(...a)); },
  login: () => ipcRenderer.invoke('login'),
  cancelLogin: () => ipcRenderer.send('login-cancel'),
  retry: () => ipcRenderer.send('retry'),
  open: (view) => ipcRenderer.send('open', view),
  nav: (what) => ipcRenderer.send('nav', what),
  drawer: (on) => ipcRenderer.send('drawer', on),
  openItem: (key) => ipcRenderer.send('open-item', key),
  readAll: () => ipcRenderer.send('read-all'),
  menu: () => ipcRenderer.send('menu'),
});
