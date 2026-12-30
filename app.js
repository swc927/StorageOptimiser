
// Storage Optimiser by SWC
// All processing is client side. No external libraries.

const el = sel => document.querySelector(sel);
const els = sel => Array.from(document.querySelectorAll(sel));

const filePicker = el('#filePicker');
const btnChoose = el('#btnChoose');
const summaryList = el('#summaryList');
const typeBreakdown = el('#typeBreakdown');
const largestTableBody = el('#largestTable tbody');
const dupeGroups = el('#dupeGroups');
const dropZone = el('#dropZone');
const imgPicker = el('#imgPicker');
const compressList = el('#compressList');

const maxWidthInput = el('#maxWidth');
const jpgQualityRange = el('#jpgQuality');
const jpgQualityVal = el('#jpgQualityVal');
const hashMode = el('#hashMode');
const darkToggle = el('#darkToggle');

// Remember UI preferences
const prefs = JSON.parse(localStorage.getItem('swc_storage_prefs') || '{}');
if (prefs.maxWidth) maxWidthInput.value = prefs.maxWidth;
if (prefs.jpgQuality) jpgQualityRange.value = prefs.jpgQuality;
if (prefs.hashMode) hashMode.value = prefs.hashMode;
if (prefs.dark) darkToggle.checked = true;
updateJpgLabel();

[jpgQualityRange, maxWidthInput, hashMode, darkToggle].forEach(i => {
  i.addEventListener('input', savePrefs);
});
function savePrefs() {
  localStorage.setItem('swc_storage_prefs', JSON.stringify({
    maxWidth: +maxWidthInput.value,
    jpgQuality: +jpgQualityRange.value,
    hashMode: hashMode.value,
    dark: darkToggle.checked
  }));
  updateJpgLabel();
  document.body.classList.toggle('dark', darkToggle.checked);
}
document.body.classList.toggle('dark', darkToggle.checked);
function updateJpgLabel(){ jpgQualityVal.textContent = jpgQualityRange.value; }

btnChoose.addEventListener('click', () => filePicker.click());
filePicker.addEventListener('change', () => handleFiles(filePicker.files));

let state = { files: [], analysed: false };

async function handleFiles(fileList) {
  state.files = Array.from(fileList);
  if (!state.files.length) return;
  await analyseFiles(state.files);
}

function fmtBytes(bytes) {
  const units = ['B','KB','MB','GB','TB'];
  let i = 0, num = bytes;
  while (num >= 1024 && i < units.length - 1) { num /= 1024; i++; }
  return `${num.toFixed(num >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}
function extOf(name) {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
}

async function analyseFiles(files) {
  // Summary
  const totalSize = files.reduce((acc, f) => acc + f.size, 0);
  const byType = new Map();
  files.forEach(f => {
    const ext = extOf(f.name);
    const key = ext || 'unknown';
    const prev = byType.get(key) || { count: 0, bytes: 0 };
    prev.count++; prev.bytes += f.size;
    byType.set(key, prev);
  });

  summaryList.innerHTML = `
    <li><strong>Total files</strong>: ${files.length}</li>
    <li><strong>Total size</strong>: ${fmtBytes(totalSize)}</li>
    <li><strong>Median size</strong>: ${fmtBytes(files.map(f => f.size).sort((a,b)=>a-b)[Math.floor(files.length/2)] || 0)}</li>
  `;
  typeBreakdown.innerHTML = '';
  Array.from(byType.entries())
    .sort((a,b) => b[1].bytes - a[1].bytes)
    .slice(0, 16)
    .forEach(([ext, val]) => {
      const chip = document.createElement('div');
      chip.className = 'chip';
      chip.textContent = `${ext} · ${val.count} · ${fmtBytes(val.bytes)}`;
      typeBreakdown.appendChild(chip);
    });

  // Largest
  const largest = [...files].sort((a,b) => b.size - a.size).slice(0, 50);
  largestTableBody.innerHTML = '';
  largest.forEach((f, idx) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${idx+1}</td>
      <td title="${f.name}">${f.name}</td>
      <td>${extOf(f.name) || 'unknown'}</td>
      <td>${fmtBytes(f.size)}</td>
      <td>${renderActionFor(f)}</td>
    `;
    largestTableBody.appendChild(tr);
  });

  // Duplicates by size then content hash
  dupeGroups.innerHTML = '<p class="muted">Scanning for duplicate content. This may take a moment for many large files.</p>';
  const bySize = new Map();
  files.forEach(f => {
    const arr = bySize.get(f.size) || [];
    arr.push(f);
    bySize.set(f.size, arr);
  });

  const groups = [];
  for (const [size, arr] of bySize.entries()) {
    if (arr.length < 2 || size === 0) continue;
    const map = new Map();
    for (const f of arr) {
      const h = await hashFile(f, hashMode.value);
      const bucket = map.get(h) || [];
      bucket.push(f);
      map.set(h, bucket);
    }
    for (const [h, bucket] of map.entries()) if (bucket.length > 1) groups.push(bucket);
  }

  if (!groups.length) {
    dupeGroups.innerHTML = '<p class="muted">No duplicate content detected among the selected files.</p>';
  } else {
    dupeGroups.innerHTML = '';
    groups.sort((a,b)=> b.length - a.length);
    groups.forEach((group, i) => {
      const wrap = document.createElement('div');
      wrap.className = 'card';
      const items = group.map(f => `<li>${f.name} · ${fmtBytes(f.size)}</li>`).join('');
      wrap.innerHTML = `<h4>Group ${i+1}</h4><ul>${items}</ul>`;
      dupeGroups.appendChild(wrap);
    });
  }

  state.analysed = true;
}

function renderActionFor(file) {
  const e = extOf(file.name);
  const isImage = ['jpg','jpeg','png','webp'].includes(e);
  if (isImage) {
    const id = crypto.randomUUID();
    queueImageThumb(file, id);
    return `<button class="btn" data-queue="${id}">Compress</button>`;
  }
  return `<span class="muted">Review manually</span>`;
}

function queueImageThumb(file, id) {
  const reader = new FileReader();
  reader.onload = () => {
    const div = document.createElement('div');
    div.className = 'thumb'; div.id = `thumb-${id}`;
    div.innerHTML = `
      <img src="${reader.result}" alt="preview" />
      <div class="row"><span>${file.name}</span><span>${fmtBytes(file.size)}</span></div>
      <div class="row"><button data-compress="${id}" class="btn">Compress</button><a data-download="${id}" class="btn" style="display:none">Download</a></div>
    `;
    compressList.prepend(div);
    div.querySelector(`[data-compress="${id}"]`).addEventListener('click', async () => {
      const res = await compressImage(reader.result, +maxWidthInput.value, +jpgQualityRange.value / 100);
      const blob = res.blob;
      const a = div.querySelector(`[data-download="${id}"]`);
      a.href = URL.createObjectURL(blob);
      a.download = file.name.replace(/\.(jpg|jpeg|png|webp)$/i, '.jpg');
      a.style.display = 'inline-block';
    });
  };
  reader.readAsDataURL(file);
}

// Compression
async function compressImage(dataUrl, maxWidth, quality) {
  const img = document.createElement('img');
  img.src = dataUrl;
  await img.decode();
  const scale = Math.min(1, maxWidth / img.naturalWidth);
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
  return { blob, width: w, height: h };
}

// Hashing
async function hashFile(file, mode) {
  const buf = await file.arrayBuffer();
  let view = new Uint8Array(buf);
  if (mode === 'fast' && view.byteLength > 512 * 1024) {
    // sample first 256 KB + last 256 KB
    const head = view.slice(0, 256*1024);
    const tail = view.slice(view.byteLength - 256*1024);
    view = new Uint8Array(head.length + tail.length);
    view.set(head, 0); view.set(tail, head.length);
  }
  const digest = await crypto.subtle.digest('SHA-256', view);
  const hex = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2,'0')).join('');
  return hex;
}

// Drop to compress
dropZone.addEventListener('click', () => imgPicker.click());
dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('dragover'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
dropZone.addEventListener('drop', e => {
  e.preventDefault(); dropZone.classList.remove('dragover');
  const files = Array.from(e.dataTransfer.files).filter(f => f.type.startsWith('image/'));
  files.forEach(f => queueImageThumb(f, crypto.randomUUID()));
});

imgPicker.addEventListener('change', () => {
  const files = Array.from(imgPicker.files).filter(f => f.type.startsWith('image/'));
  files.forEach(f => queueImageThumb(f, crypto.randomUUID()));
});

// Delegate clicks for largest table compress buttons
document.addEventListener('click', e => {
  const id = e.target?.dataset?.queue;
  if (!id) return;
  // The thumb is already created in queueImageThumb after reading
  // Nothing extra to do here
});

// Sharing preset
;(() => {
  const field = id => document.getElementById(id);
  const control = field('toolExtra');
  control.addEventListener('click', () => {
    const values = {"maxWidth": 1280, "jpgQuality": 75};
    for (const [key, value] of Object.entries(values)) {
      const input = field(key);
      input.value = value;
      input.dispatchEvent(new Event('input', {bubbles: true}));
      input.dispatchEvent(new Event('change', {bubbles: true}));
    }
  });
})();
