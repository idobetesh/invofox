const el = (id) => document.getElementById(id);
const headers = { 'X-OCR-Preview': '1' };
let original = '';
let revision = '';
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
  const mode = draft === original ? 'Worker default' : 'Temporary edit';
  const prefix = draft === original ? mode : mode + ' based on';
  el('mode').textContent = revision ? `${prefix} ${revision}` : mode;
  el('reset').disabled = busy || draft === original;
  el('prompt').disabled = busy || !original;
  picker.disabled = busy || !original;
  zone.classList.toggle('awaiting-file', !picker.disabled && !picker.files.length);
  const count = picker.files.length;
  zone.classList.toggle('has-files', count > 0);
  el('selection').textContent = count
    ? count === 1
      ? '1 document selected'
      : count + ' documents · OCR runs on the checked file only'
    : 'Drop a document here';
  el('browse').textContent = count ? 'Drop or browse to replace' : 'or click to browse';
  for (const [index, button] of Array.from(el('documents').children).entries()) {
    button.disabled = busy;
    button.setAttribute('aria-pressed', String(index === selectedIndex));
  }
  el('clear').disabled = busy;
  el('run').disabled = busy || !configured || !draft.trim() || !el('file').files.length;
  el('run').textContent = busy ? 'Extracting…' : count > 1 ? 'Run OCR on selected file' : 'Run OCR';
}

async function loadPrompt() {
  try {
    const data = await request();
    original = data.prompt;
    const { version, updatedAt } = data.promptMeta || {};
    revision = version && updatedAt ? `v${version} · Updated ${updatedAt}` : '';
    configured = data.configured === true;
    el('missing-key').hidden = data.configured !== false;
    el('login').hidden = true;
    el('prompt').value = original;
    clearResult();
  } catch (error) {
    el('status').textContent = error.message;
  }
}

let currentResult;

function showResult(result) {
  currentResult = result;
  el('pages').textContent = result.pages;
  el('tokens').textContent = result.usage.totalTokens.toLocaleString('en-US');
  el('cost').textContent = '$' + result.usage.costUSD.toFixed(6);
  renderMode(true);
  el('summary').hidden = true;
  el('results').hidden = false;
  el('decision').hidden = false;
}

function formatFields(data) {
  const text = (value) =>
    value == null ? null : typeof value === 'object' ? JSON.stringify(value) : String(value);
  const money = (amount) => {
    if (typeof amount !== 'number') return text(amount);
    const formatted = amount.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 6,
    });
    return [formatted, text(data.currency)].filter(Boolean).join(' ');
  };
  return {
    Reason: text(data.rejection_reason),
    Vendor: text(data.vendor_name),
    'Invoice number': text(data.invoice_number),
    'Invoice date': text(data.invoice_date),
    Category: text(data.category),
    Confidence:
      typeof data.confidence === 'number'
        ? Math.round(data.confidence * 100) + '%'
        : text(data.confidence),
    Subtotal: money(data.subtotal),
    VAT: money(data.vat_amount),
    Total: money(data.total_amount),
  };
}

function renderMode(worker) {
  if (!currentResult) return;
  const { decision, extraction, modelExtraction } = currentResult;
  const data = worker ? extraction : modelExtraction;
  el('with-worker').setAttribute('aria-pressed', String(worker));
  el('model-only').setAttribute('aria-pressed', String(!worker));
  el('decision').hidden = !worker;
  el('decision').dataset.state = worker ? decision : '';
  el('decision').textContent = worker ? 'Worker · ' + decision : '';
  el('fields').replaceChildren();
  const originalFields = formatFields(modelExtraction);
  const fields = formatFields(data);
  if (worker && extraction.chargeVerified !== undefined) {
    fields['Charge check'] = extraction.chargeVerified
      ? 'Matched PDF charge and top-up'
      : 'Could not verify from document';
  }
  for (const [label, value] of Object.entries(fields)) {
    const before = originalFields[label];
    const changed = worker && Object.hasOwn(originalFields, label) && before !== value;
    if (!changed && !value && (label === 'Reason' || !data.is_invoice)) continue;
    const row = document.createElement('div');
    if (label === 'Total') row.className = 'total';
    const key = document.createElement('dt');
    key.textContent = label;
    const field = document.createElement('dd');
    if (changed) {
      const previous = document.createElement('del');
      previous.dir = 'auto';
      previous.textContent = before ?? '—';
      field.append(previous, ' → ');
      field.className = 'changed';
    }
    const final = document.createElement('bdi');
    final.textContent = value ?? '—';
    field.append(final);
    row.append(key, field);
    el('fields').append(row);
  }
  el('output').textContent = JSON.stringify(data, null, 2);
}

el('model-only').onclick = () => renderMode(false);
el('with-worker').onclick = () => renderMode(true);

function clearResult() {
  currentResult = undefined;

  el('results').hidden = true;
  el('decision').hidden = true;
  el('decision').textContent = '';
  el('fields').replaceChildren();
  el('json').open = false;
  el('summary').hidden = false;
  el('summary').textContent = 'Select a document and run OCR to see the extracted fields.';
  el('output').textContent = '';
  if (original) el('status').textContent = '';
  update();
}

el('login').onsubmit = (event) => {
  event.preventDefault();
  headers.Authorization = 'Bearer ' + el('password').value;
  el('password').value = '';
  loadPrompt();
};
const picker = el('file');
const zone = el('drop-zone');

let selectedIndex = 0;

function clearCards() {
  selectedIndex = 0;
  el('documents').replaceChildren();
}

async function renderThumbnail(file, icon) {
  // Only paint decoded pixels. Never assign uploaded content to a URL.
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { resizeWidth: 84, resizeHeight: 104 });
    if (!icon.isConnected) return;
    const canvas = document.createElement('canvas');
    canvas.width = 84;
    canvas.height = 104;
    canvas.className = 'doc-thumb';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    icon.replaceWith(canvas);
  } catch {
    // Keep the file icon for unsupported or invalid images.
  } finally {
    bitmap?.close();
  }
}

function documentCard(file, index) {
  const button = document.createElement('button');
  button.type = 'button';
  const format = file.name.split('.').pop().toUpperCase();
  const icon = document.createElement('span');
  icon.className = format === 'PDF' ? 'doc-thumb pdf' : 'doc-thumb';
  icon.textContent = format;
  icon.setAttribute('aria-hidden', 'true');
  button.append(icon);
  if (['PNG', 'JPG', 'JPEG', 'WEBP'].includes(format)) {
    renderThumbnail(file, icon);
  }
  const info = document.createElement('span');
  const name = document.createElement('bdi');
  name.textContent = file.name;
  const size = document.createElement('small');
  size.textContent =
    format +
    ' · ' +
    (file.size < 1048576
      ? Math.ceil(file.size / 1024) + ' KB'
      : (file.size / 1048576).toFixed(1) + ' MB');
  info.append(name, size);
  button.append(info);
  button.onclick = () => {
    if (selectedIndex === index) return;
    selectedIndex = index;
    clearResult();
  };
  return button;
}

function selectDocument(files) {
  clearCards();
  const batch = Array.from(files);
  let error = '';
  if (batch.some((file) => !file.size || file.size > 10 * 1024 * 1024))
    error = 'Each file must be nonempty and up to 10 MB.';
  else if (batch.some((file) => !/\.(jpe?g|png|webp|heic|heif|pdf)$/i.test(file.name)))
    error = 'Choose supported images or PDFs only.';
  if (error) picker.value = '';
  else {
    picker.files = files;
    batch.forEach((file, index) => el('documents').append(documentCard(file, index)));
  }
  clearResult();
  if (error) el('status').textContent = error;
}

picker.onchange = () => selectDocument(picker.files);
// Prevent the browser from opening a file dropped outside the target.
for (const type of ['dragover', 'drop']) {
  document.addEventListener(type, (event) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    const allowed = !picker.disabled && zone.contains(event.target);
    zone.classList.toggle('dragging', allowed && type === 'dragover');
    if (type === 'dragover') event.dataTransfer.dropEffect = allowed ? 'copy' : 'none';
    else if (allowed) selectDocument(event.dataTransfer.files);
  });
}
zone.ondragleave = () => zone.classList.remove('dragging');
el('prompt').oninput = clearResult;
el('reset').onclick = () => {
  el('prompt').value = original;
  clearResult();
};
el('clear').onclick = () => {
  clearCards();
  picker.value = '';
  el('reset').click();
  clearResult();
};
el('run').onclick = async () => {
  const file = picker.files[selectedIndex];
  clearResult();
  busy = true;
  update();
  el('summary').textContent = 'Running extraction…';
  el('result-loading').hidden = false;
  try {
    const encoded = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.readAsDataURL(file);
    });
    const result = await request({
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ file: encoded, prompt: el('prompt').value }),
    });
    showResult(result);
  } catch (error) {
    el('summary').textContent = 'No result';
    if (error.message === el('missing-key').textContent.trim()) {
      configured = false;
      el('missing-key').hidden = false;
      return;
    }
    el('status').textContent = error.message;
  } finally {
    el('result-loading').hidden = true;
    busy = false;
    update();
  }
};
window.addEventListener('pagehide', () => {
  clearCards();
  picker.value = '';
  el('prompt').value = original;
  clearResult();
});
loadPrompt();
