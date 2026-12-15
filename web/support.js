'use strict';
// Online-Support: Formular schickt an /api/support, das Team antwortet per E-Mail (src/websupport.js).
const form = document.querySelector('#sp-form'), msg = document.querySelector('#sp-msg');
const say = (t, bad) => { msg.textContent = t; msg.dataset.bad = bad ? '1' : ''; };
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = form.elements, btn = form.querySelector('button[type=submit]');
  if (!f.consent.checked) return say('Bitte stimme der Verarbeitung deiner Angaben zu.', true);
  for (const k of ['name', 'email', 'subject', 'message']) if (!f[k].value.trim()) { f[k].focus(); return say('Bitte fülle alle Felder aus.', true); }
  btn.disabled = true; say('Wird gesendet …');
  try {
    const r = await fetch('/api/support', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: f.name.value, email: f.email.value, category: f.category.value, subject: f.subject.value, message: f.message.value, consent: true, website: f.website.value }) });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) { say(out.error || 'Das hat nicht geklappt. Bitte versuche es noch einmal.', true); btn.disabled = false; return; }
    document.querySelector('#sp-num').textContent = out.number ? `#${out.number}` : '';
    form.hidden = true; document.querySelector('#sp-done').hidden = false; window.scrollTo({ top: 0 });
  } catch { say('Keine Verbindung. Bitte versuche es noch einmal.', true); btn.disabled = false; }
});
