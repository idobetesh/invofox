const el = (id) => document.getElementById(id);
const headers = { 'X-OCR-Preview': '1' };
let original = '';
let configured = false;
let busy = false;

async function request(options = {}) {
  const response = await fetch('/api/ocr-preview', { headers, cache: 'no-store', ...options });
  if (response.status === 401) {
    el('login').hidden = false;
    throw new Error('Enter your admin password to continue.');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Preview unavailable.');
  return data;
}

function update() {
  const draft = el('prompt').value;
  el('mode').textContent = draft === original ? 'Worker default' : 'Temporary edit';
  el('reset').disabled = busy || draft === original;
  el('prompt').disabled = busy || !original;
  el('file').disabled = busy || !configured;
  el('clear').disabled = busy;
  el('run').disabled = busy || !configured || !draft.trim() || !el('file').files.length;
  el('run').textContent = busy ? 'Extracting…' : 'Run OCR';
}

async function loadPrompt() {
  try {
    const data = await request();
    original = data.prompt;
    configured = data.configured;
    el('login').hidden = true;
    el('prompt').value = original;
    el('status').textContent = configured
      ? ''
      : 'Set OPENAI_API_KEY in tools/admin/.env and restart admin to enable OCR.';
    update();
  } catch (error) {
    el('status').textContent = error.message;
  }
}

function clearResult() {
  el('summary').textContent = 'Select a document and run OCR to see the extracted fields.';
  el('output').textContent = '';
  if (configured) el('status').textContent = '';
  update();
}

el('login').onsubmit = (event) => {
  event.preventDefault();
  headers.Authorization = 'Bearer ' + el('password').value;
  el('password').value = '';
  loadPrompt();
};
el('file').onchange = clearResult;
el('prompt').oninput = clearResult;
el('reset').onclick = () => {
  el('prompt').value = original;
  clearResult();
};
el('clear').onclick = () => {
  el('file').value = '';
  el('reset').click();
  clearResult();
};
el('run').onclick = async () => {
  const file = el('file').files[0];
  clearResult();
  if (!file.size || file.size > 10 * 1024 * 1024) {
    el('status').textContent = 'Choose a nonempty file up to 10 MB.';
    return;
  }
  busy = true;
  update();
  el('summary').textContent = 'Running extraction…';
  try {
    const encoded = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.readAsDataURL(file);
    });
    const { decision, pages, usage, extraction } = await request({
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ file: encoded, prompt: el('prompt').value }),
    });
    el('summary').textContent =
      decision +
      ' · ' +
      pages +
      ' page(s) · ' +
      usage.totalTokens +
      ' tokens · ~$' +
      usage.costUSD.toFixed(6);
    el('output').textContent = JSON.stringify(extraction, null, 2);
  } catch (error) {
    el('summary').textContent = 'No result';
    el('status').textContent = error.message;
  } finally {
    busy = false;
    update();
  }
};
window.addEventListener('pagehide', () => {
  el('file').value = '';
  el('prompt').value = original;
  clearResult();
});
loadPrompt();
