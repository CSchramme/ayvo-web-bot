'use strict';
// Läuft vor dem ersten Zeichnen: gemerkte Ansicht (hell/dunkel) setzen, damit nichts aufblitzt
(() => {
  let t = 'dark';
  try { t = localStorage.getItem('ayvo.theme') || 'dark'; } catch { /* ohne Speicher: dunkel */ }
  document.documentElement.dataset.theme = t === 'light' ? 'light' : 'dark';
  document.documentElement.classList.add('js');
})();
