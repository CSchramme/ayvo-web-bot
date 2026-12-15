'use strict';
// Cookie-Hinweis: Ayvo setzt nur technisch notwendige Cookies (Anmeldung, Sitzung) und kein Tracking.
// Deshalb ist es ein Hinweis zum Wegklicken, keine Einwilligungsabfrage. Merkt sich die Bestätigung im Browser (Local Storage).
(() => {
  const KEY = 'ayvo-cookie-hinweis-v1';
  try { if (localStorage.getItem(KEY)) return; } catch { /* ohne Local Storage: Hinweis bleibt, kein Absturz */ }
  const css = document.createElement('link');
  css.rel = 'stylesheet'; css.href = '/cookie.css';
  document.head.append(css);
  const box = document.createElement('div');
  box.className = 'ck'; box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Hinweis zu Cookies');
  box.innerHTML = '<p class="ck-text"><strong>Nur notwendige Cookies.</strong> Wir nutzen Cookies für die Anmeldung und den Betrieb der Seite. Kein Tracking, keine Werbung. <a href="/datenschutz#cookies">Mehr dazu</a></p><button type="button" class="ck-btn">Verstanden</button>';
  box.querySelector('button').addEventListener('click', () => {
    try { localStorage.setItem(KEY, '1'); } catch { /* nicht speicherbar: Hinweis kommt beim nächsten Besuch wieder */ }
    box.classList.add('out');
    setTimeout(() => box.remove(), 300);
  });
  document.body.append(box);
})();
