document.querySelector('#api-base').textContent = `${location.origin}/v1`;
document.querySelectorAll('[data-api-origin]').forEach((el) => { el.textContent = location.origin; });

document.querySelectorAll('[data-copy]').forEach((button) => {
  if (!navigator.clipboard) return;
  button.hidden = false;
  let reset;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(button.nextElementSibling.textContent);
      button.textContent = 'Kopiert';
    } catch {
      button.textContent = 'Bitte manuell kopieren';
    }
    clearTimeout(reset);
    reset = setTimeout(() => { button.textContent = 'Kopieren'; }, 1800);
  });
});

const form = document.querySelector('#api-test');
const key = document.querySelector('#hub-key');
const endpoint = document.querySelector('#test-endpoint');
const body = document.querySelector('#test-body');
const status = document.querySelector('#test-status');
const output = document.querySelector('#test-output');
const image = document.querySelector('#test-image');
const submit = form.querySelector('button');
const paths = { chat: '/v1/chat/completions', web: '/v1/chat/completions', images: '/v1/images/generations', speech: '/v1/speech', voices: '/v1/speech', models: '/v1/models', pubstats: '/v1/public/stats', dcstats: '/v1/discord/stats' };
const getOnly = new Set(['models', 'voices', 'pubstats', 'dcstats']);
const samples = { chat: body.value, web: JSON.stringify({ web_search: true, messages: [{ role: 'user', content: 'Was ist neu in der aktuellen Version von Home Assistant?' }] }, null, 2), images: JSON.stringify({ prompt: 'Ein Leuchtturm im Nebel', output_format: 'png' }, null, 2), speech: JSON.stringify({ input: 'Willkommen zu Hause.', voice: 'main' }, null, 2) };
let sound = null, player = null; // Web Audio: Die Sicherheitsregeln der Seite erlauben keine Ton-Dateien aus dem Speicher
let selected = endpoint.value;
const busy = (value) => { submit.disabled = value; endpoint.disabled = value; };
function clearResult() {
  output.hidden = true;
  output.textContent = '';
  image.hidden = true;
  image.removeAttribute('src');
  sound?.stop();
  sound = null;
  status.textContent = '';
}
endpoint.addEventListener('change', () => {
  if (!getOnly.has(selected)) samples[selected] = body.value;
  selected = endpoint.value;
  document.querySelector('label[for=test-body]').hidden = body.hidden = getOnly.has(selected);
  document.querySelector('label[for=hub-key]').hidden = key.hidden = selected === 'pubstats';
  key.required = selected !== 'pubstats';
  body.value = samples[selected] ?? '';
  clearResult();
});
busy(false);

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const isPost = !getOnly.has(selected);
  const token = key.value.trim();
  clearResult();
  if (selected !== 'pubstats' && !token.startsWith('ayhub_')) {
    status.textContent = 'Gib einen Hub-Schlüssel mit dem Präfix ayhub_ ein.';
    key.focus();
    return;
  }
  let payload;
  if (isPost) {
    try { payload = JSON.parse(body.value); } catch {
      status.textContent = 'Prüfe das JSON der Anfrage.';
      body.focus();
      return;
    }
  }

  busy(true);
  const audio = selected === 'speech' ? (player ??= new AudioContext()) : null; // vor dem ersten await: Safari erlaubt Ton nur direkt nach dem Tippen
  audio?.resume();
  status.textContent = 'Anfrage läuft …';
  const headers = selected === 'pubstats' ? {} : { Authorization: `Bearer ${token}` };
  if (isPost) headers['Content-Type'] = 'application/json';
  try {
    const response = await fetch(paths[selected], {
      method: isPost ? 'POST' : 'GET',
      body: isPost ? body.value : undefined,
      headers,
      credentials: 'omit',
      redirect: 'error',
    });
    const isJson = response.headers.get('Content-Type')?.startsWith('application/json');
    if (audio && response.ok && !isJson) {
      const bytes = await response.arrayBuffer(), size = Math.round(bytes.byteLength / 1024);
      status.textContent = `HTTP ${response.status}, ${size} KB ${response.headers.get('Content-Type')}, ${response.headers.get('X-Ayvo-Characters')} Zeichen`;
      try {
        sound = audio.createBufferSource();
        sound.buffer = await audio.decodeAudioData(bytes);
        sound.connect(audio.destination);
        sound.start();
      } catch { sound = null; status.textContent += '. Dieses Format kann der Browser nicht abspielen.'; }
      return;
    }
    const result = isJson ? await response.json() : await response.text();
    status.textContent = `HTTP ${response.status}`;
    if (selected === 'images' && response.ok && Array.isArray(result?.data)) {
      const format = payload?.output_format ?? 'png';
      const b64 = result.data[0]?.b64_json;
      if (['png', 'webp', 'jpeg', 'gif'].includes(format) && typeof b64 === 'string') {
        image.src = `data:image/${format};base64,${b64}`;
        image.hidden = false;
      }
      result.data = result.data.map((item) => item?.b64_json ? { ...item, b64_json: `[${item.b64_json.length} Base64-Zeichen]` } : item);
    }
    output.textContent = isJson ? JSON.stringify(result, null, 2) : result;
    output.hidden = false;
  } catch {
    status.textContent = 'Die API-Anfrage konnte nicht abgeschlossen werden.';
  } finally {
    busy(false);
  }
});
