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
const chat = document.querySelector('#chat-body');
const status = document.querySelector('#test-status');
const output = document.querySelector('#test-output');
const buttons = form.querySelectorAll('button');
const busy = (value) => buttons.forEach((button) => { button.disabled = value; });
busy(false);

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const isChat = event.submitter?.value === 'chat';
  const token = key.value.trim();
  output.hidden = true;
  output.textContent = '';
  if (!token.startsWith('ayhub_')) {
    status.textContent = 'Gib einen Hub-Schlüssel mit dem Präfix ayhub_ ein.';
    key.focus();
    return;
  }
  if (isChat) {
    try { JSON.parse(chat.value); } catch {
      status.textContent = 'Prüfe das JSON der Chat-Anfrage.';
      chat.focus();
      return;
    }
  }

  busy(true);
  status.textContent = 'Anfrage läuft …';
  const headers = { Authorization: `Bearer ${token}` };
  if (isChat) headers['Content-Type'] = 'application/json';
  try {
    const response = await fetch(isChat ? '/v1/chat/completions' : '/v1/models', {
      method: isChat ? 'POST' : 'GET',
      body: isChat ? chat.value : undefined,
      headers,
      credentials: 'omit',
      redirect: 'error',
    });
    const isJson = response.headers.get('Content-Type')?.startsWith('application/json');
    const result = isJson ? await response.json() : await response.text();
    status.textContent = `HTTP ${response.status}`;
    output.textContent = isJson ? JSON.stringify(result, null, 2) : result;
    output.hidden = false;
    const firstModel = response.ok && !isChat && isJson ? result.data?.[0]?.id : null;
    if (firstModel && chat.value === chat.defaultValue) {
      chat.value = JSON.stringify({ ...JSON.parse(chat.defaultValue), model: firstModel }, null, 2);
    }
  } catch {
    status.textContent = 'Die API-Anfrage konnte nicht abgeschlossen werden.';
  } finally {
    busy(false);
  }
});
