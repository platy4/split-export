/* Split Export panel: lists the clip groups (gap-separated runs of clips) holding the selected clips and
   exports each one with one preset, straight from Premiere. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');

const TICKS = 254016000000;
const panelDir = fs.realpathSync(path.dirname(
  decodeURIComponent(location.pathname).replace(/^\/([A-Za-z]:)/, '$1')));
const LOG = path.join(panelDir, 'panel_log.txt');
const SETTINGS = path.join(panelDir, 'settings.json');
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const log = (s) => { try { fs.appendFileSync(LOG, new Date().toISOString() + ' ' + s + '\n'); } catch (e) {} };
const evalES = (code, quiet) => new Promise((res) => window.__adobe_cep__.evalScript(code, (out) => {
  if (!quiet) { log('> ' + code.slice(0, 300)); log('< ' + String(out).slice(0, 1000)); }
  res(out);
}));
const parse = (s) => { try { return JSON.parse(s); } catch (e) { return { error: String(s) }; } };

try { $('logo').innerHTML = fs.readFileSync(path.join(panelDir, 'logo', 'split-export-icon-small.svg'), 'utf8'); } catch (e) {}
// version next to the name, read from the panel's own manifest so it follows each release
try {
  const mv = /ExtensionBundleVersion="([^"]+)"/.exec(fs.readFileSync(path.join(panelDir, 'CSXS', 'manifest.xml'), 'utf8'));
  if (mv) $('ver').textContent = 'v' + mv[1];
} catch (e) {}

// ---- settings: kept in settings.json next to the panel (survives a change of extension id) ----
let settings = {};
try { settings = JSON.parse(fs.readFileSync(SETTINGS, 'utf8')); } catch (e) {}
const saveSettings = () => { try { fs.writeFileSync(SETTINGS, JSON.stringify(settings, null, 2)); } catch (e) {} };

// user presets, like Premiere's own Preset list: Documents\Adobe\Adobe Media Encoder\<version>\Presets\*.epr,
// newest version first, one entry per name
function userPresets() {
  const root = path.join(os.homedir(), 'Documents', 'Adobe', 'Adobe Media Encoder');
  let vers = [];
  try { vers = fs.readdirSync(root).sort((a, b) => parseFloat(b) - parseFloat(a)); } catch (e) {}
  const seen = new Map();
  for (const v of vers) {
    let files = [];
    try { files = fs.readdirSync(path.join(root, v, 'Presets')); } catch (e) { continue; }
    for (const f of files) {
      if (!/\.epr$/i.test(f)) continue;
      const name = f.replace(/\.epr$/i, '');
      if (!seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), { name, path: path.join(root, v, 'Presets', f) });
    }
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}
// Premiere's own presets for H.264, as listed in its Export Settings: <Premiere>\MediaIO\systempresets\<H.264 id>\*.epr,
// minus the Adobe Stock and social media ones it doesn't list there, named in Premiere's language
const H264_DIR = '4E49434B_48323634';
const MAC = typeof process !== 'undefined' && process.platform === 'darwin';
// the folder holding MediaIO: <Program Files>\Adobe\Adobe Premiere Pro 2022 on Windows,
// /Applications/Adobe Premiere Pro 2025/Adobe Premiere Pro 2025.app/Contents (or …/Contents/Resources) on macOS
const presetRoot = (d) => {
  for (const c of [d, path.join(d, 'Contents'), path.join(d, 'Contents', 'Resources'), path.join(d, 'Resources')]) {
    if (fs.existsSync(path.join(c, 'MediaIO', 'systempresets'))) return c;
  }
  return '';
};
function premiereDir() {
  // the panel runs inside Premiere: walk up from its own engine (…\Adobe Premiere Pro 2022\CEPHtmlEngine\…,
  // …/Adobe Premiere Pro 2025.app/Contents/CEP/CEPHtmlEngine/CEPHtmlEngine.app/Contents/Frameworks/… on macOS)
  try {
    let d = path.dirname(process.execPath);
    for (let i = 0; i < 10 && d !== path.dirname(d); i++, d = path.dirname(d)) {
      const r = presetRoot(d);
      if (r) return r;
    }
  } catch (e) {}
  const root = MAC ? '/Applications' : 'C:\\Program Files\\Adobe';
  try {
    const dirs = fs.readdirSync(root).filter((n) => /^Adobe Premiere Pro/i.test(n)).sort().reverse();
    for (const n of dirs) {
      let r = presetRoot(path.join(root, n));
      if (!r && MAC) {   // /Applications/Adobe Premiere Pro 2025/Adobe Premiere Pro 2025.app
        try {
          for (const a of fs.readdirSync(path.join(root, n))) {
            if (/\.app$/i.test(a) && (r = presetRoot(path.join(root, n, a)))) break;
          }
        } catch (e) {}
      }
      if (r) return r;
    }
  } catch (e) {}
  return '';
}
// Premiere's translations of its preset names: <Premiere>\Dictionaries\<locale>\ame.libraries.<locale>.dat
function dictFile(app, loc) {
  const name = 'ame.libraries.' + loc + '.dat';
  for (const d of [app, path.join(app, 'Resources'), path.join(app, 'Contents', 'Resources'), path.dirname(app)]) {
    const f = path.join(d, 'Dictionaries', loc, name);
    if (fs.existsSync(f)) return f;
  }
  return '';
}
function systemPresets() {
  const app = premiereDir();
  try { log('platform ' + process.platform + ', engine ' + process.execPath + ', Premiere presets in ' + (app || '(not found)')); } catch (e) {}
  if (!app) return [];
  let names = {};
  try {
    const env = JSON.parse(window.__adobe_cep__.getHostEnvironment());
    const loc = env.appUILocale || env.appLocale || 'en_US';
    const dict = dictFile(app, loc);
    log('preset names from ' + (dict || '(no dictionary for ' + loc + ')'));
    const dat = fs.readFileSync(dict, 'utf8');
    const re = /"\$\$\$\/AME\/EncoderHost\/Presets\/([0-9a-fA-F-]+)\/PresetName=([^"]*)"/g;
    let m;
    while ((m = re.exec(dat))) names[m[1].toLowerCase()] = m[2];
  } catch (e) {}
  const dir = path.join(app, 'MediaIO', 'systempresets', H264_DIR);
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => /\.epr$/i.test(f)); } catch (e) {}
  const out = [];
  for (const f of files.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) {
    let head = '';
    try { head = fs.readFileSync(path.join(dir, f), 'utf8').slice(0, 4000); } catch (e) { continue; }
    const folder = (/<FolderDisplayPath>([^<]*)/.exec(head) || [])[1] || '';
    if (/Adobe Stock|Social Media/i.test(folder)) continue;
    const id = ((/<PresetID>([^<]*)/.exec(head) || [])[1] || '').toLowerCase();
    const en = ((/<PresetName>[^<]*?=([^<]*?)\)?<\/PresetName>/.exec(head) || [])[1]) || f.replace(/^\d+ - /, '').replace(/\.epr$/i, '');
    out.push({ name: names[id] || en, path: path.join(dir, f), system: true });
  }
  log(out.length + ' built-in H.264 presets');
  return out;
}
let presets = userPresets();
const sysPresets = systemPresets();
const knownPreset = (p) => presets.concat(sysPresets).some((x) => x.path.toLowerCase() === String(p).toLowerCase());
let presetPath = settings.preset && fs.existsSync(settings.preset) ? settings.preset
  : ((presets.find((p) => /^insta/i.test(p.name)) || presets[0] || sysPresets[0] || {}).path || '');
// the Mac file dialog answers with a URL ("file:/Users/me/Exports/"); turn any such answer into a plain path
function toPath(p) {
  if (!p) return '';
  if (/^file:/i.test(p)) { try { p = require('url').fileURLToPath(new URL(p).href); } catch (e) { p = decodeURIComponent(p.replace(/^file:\/*/i, '/')); } }
  p = path.normalize(p);
  return p.length > 1 && /[\\/]$/.test(p) && !/^[A-Za-z]:[\\/]$/.test(p) ? p.slice(0, -1) : p;
}
let folderPath = toPath(settings.folder);

function showSettings() {
  const sel = $('preset');
  const list = presets.slice();
  if (presetPath && !knownPreset(presetPath)) {
    list.push({ name: path.basename(presetPath, '.epr'), path: presetPath });   // one picked with Browse…
  }
  const opt = (p) => `<option value="${esc(p.path)}"${p.path.toLowerCase() === (presetPath || '').toLowerCase() ? ' selected' : ''}>${esc(p.name)}</option>`;
  const sep = '<option disabled>──────────</option>';
  sel.innerHTML = (presetPath ? '' : '<option value="" disabled selected>Pick a preset</option>') +
    list.map(opt).join('') + (list.length && sysPresets.length ? sep : '') + sysPresets.map(opt).join('') +
    sep + '<option value="__browse">Browse…</option>';
  sel.title = presetPath;
  sel.classList.toggle('missing', !presetPath || !fs.existsSync(presetPath));
  sel.disabled = busy;
  const fo = $('folder'), dir = folderPath || defaultFolder();
  fo.textContent = dir || 'next to the project (save it first)';
  fo.title = dir;
  $('folderRow').classList.toggle('busy', busy);
}

// ---- timeline ----
let info = null;          // last pc_blocks() result
let rowState = {};        // key -> 'busy' | 'done' | 'fail'
let busy = false;
let result = null;        // what the last export showed: { todo, selSig }
let tick = null, t0 = 0;

const keyOf = (b) => info.id + '|' + b.start + '|' + b.end;
const defaultFolder = () => (info && info.projDir) ? path.join(info.projDir, 'Split Export') : '';
const dur = (b) => (Number(b.end) - Number(b.start)) / TICKS;
// lengths: "12.4 s" under a minute, "1:05 min" from a minute up
const fmtLen = (sec) => {
  if (sec < 59.95) return sec.toFixed(1) + ' s';
  const r = Math.round(sec);
  return Math.floor(r / 60) + ':' + String(r % 60).padStart(2, '0') + ' min';
};
const clock = (ms) => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const plural = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');
const bare = (n) => String(n).replace(/\.(mp4|mov|mxf|avi|mkv|m4v|mts|m2ts|wav|mp3|png|jpe?g|psd|tiff?)$/i, '');

function chosen() {
  if (!info || info.error) return [];
  return info.blocks.map((b, i) => ({ b, i })).filter((x) => x.b.sel);
}
const selSig = () => chosen().map((x) => keyOf(x.b)).join(',');

async function refresh() {
  if (busy) return;
  const next = parse(await evalES('pc_blocks()', true));
  if (busy) return;
  if (info && JSON.stringify(next) === JSON.stringify(info)) return;
  info = next;
  // a new selection replaces the last export's result
  if (result && (info.error || selSig() !== result.selSig)) { result = null; rowState = {}; $('progress').hidden = true; }
  render();
}

const I_PICK = '<svg viewBox="0 0 24 24"><rect x="2.5" y="5.5" width="14" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 2"/><path d="M13 11l8 3.2-3.4 1.3 2.6 3.4-1.7 1.2-2.6-3.4-2 2.9z" fill="currentColor"/></svg>';
const emptyBox = (title, sub) => `<div class="empty">${I_PICK}<div><b>${esc(title)}</b><span>${esc(sub)}</span></div></div>`;

// a group of touching clips reads "A + B + C" when it fits, else "A + B + 1 other" … "A + 2 others"
function fitNames() {
  for (const el of document.querySelectorAll('.li .nm[data-names]')) {
    const names = JSON.parse(el.dataset.names);
    const tries = [names.join(' + ')];
    for (let k = names.length - 1; k >= 1; k--) tries.push(names.slice(0, k).join(' + ') + ' + ' + plural(names.length - k, 'other'));
    let pick = tries[tries.length - 1];
    for (const t of tries) { el.textContent = t; if (el.scrollWidth <= el.clientWidth) { pick = t; break; } }
    el.textContent = pick;
    el.title = pick === tries[0] && el.scrollWidth <= el.clientWidth ? '' : names.join('\n');
  }
}
window.addEventListener('resize', fitNames);

function render() {
  const list = $('list');
  $('proj').textContent = info && !info.error ? (info.proj || info.seq) : '';
  const shown = busy || result ? (busy ? exporting : result.todo) : chosen();
  if (!info) {
    list.className = ''; list.innerHTML = ''; $('count').textContent = '';
  } else if (info.error && !busy) {
    list.className = ''; list.innerHTML = emptyBox('No sequence open', info.error); $('count').textContent = '';
  } else if (!shown.length) {
    list.className = ''; list.innerHTML = emptyBox('Nothing selected', 'Select the clips to export on the timeline.');
    $('count').textContent = '';
  } else {
    list.className = 'rows';
    const total = shown.reduce((a, x) => a + dur(x.b), 0);
    $('count').textContent = shown.length + ' · ' + fmtLen(total);
    const mark = { done: '✓', busy: '●', fail: '✗', wait: '·' };
    list.innerHTML = shown.map(({ b }) => {
      const st = rowState[keyOf(b)] || (busy ? 'wait' : '');
      const names = (b.names && b.names.length ? b.names : [b.name]).map(bare);
      return `<div class="li ${st}"><span class="st">${mark[st] || ''}</span>` +
             `<span class="nm" data-names="${esc(JSON.stringify(names))}"></span><span class="d">${fmtLen(dur(b))}</span></div>`;
    }).join('');
    fitNames();
  }
  showSettings();
  const n = chosen().length;
  $('go').disabled = busy || !n || !presetPath;
  $('goText').textContent = busy ? 'Exporting…' : n ? 'Export ' + plural(n, 'clip') : 'Export';
}

function progress(state, frac, label, sub) {
  $('progress').hidden = false;
  $('progress').className = state;
  $('fill').style.width = Math.round(frac * 100) + '%';
  $('plabel').innerHTML = esc(label) + (sub ? ' · <span class="muted">' + esc(sub) + '</span>' : '');
}

// ---- export ----
const safe = (s) => String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').trim() || 'clip';
// files are "<project>_01.mp4", "_02"…; a new batch carries on after the highest number already in the folder
function firstFreeNumber(dir, base) {
  const escRe = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('^' + escRe + '_(\\d+)\\.mp4$', 'i');
  let max = 0;
  try { for (const f of fs.readdirSync(dir)) { const m = re.exec(f); if (m) max = Math.max(max, Number(m[1])); } } catch (e) {}
  return max + 1;
}
const numbered = (dir, base, n) => path.join(dir, base + '_' + String(n).padStart(2, '0') + '.mp4');

function stopWith(msg) {
  progress('failed', 0, msg);
  $('elapsed').textContent = ''; $('status').textContent = ''; $('openDir').hidden = true;
}

let lastExportDir = '';
let exporting = [];

async function exportAll() {
  const todo = chosen();
  if (!todo.length || busy) return;
  if (!presetPath || !fs.existsSync(presetPath)) return stopWith('Pick your export preset first.');
  const dir = folderPath || defaultFolder();
  if (!dir) return stopWith('Save the project or pick a folder first.');
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { return stopWith('Can\'t create ' + dir); }

  busy = true; exporting = todo; rowState = {}; result = null;
  $('status').textContent = ''; $('openDir').hidden = true;
  t0 = Date.now();
  $('elapsed').textContent = '0:00';
  tick = setInterval(() => { $('elapsed').textContent = clock(Date.now() - t0); }, 1000);
  const seqId = info.id, seqName = info.seq;
  const base = safe(info.proj || seqName);
  let num = firstFreeNumber(dir, base);
  const io = parse(await evalES('pc_saveIO()'));
  log('export ' + todo.length + ' from "' + seqName + '" to ' + dir + ' with ' + presetPath);

  let ok = 0;
  const fails = [];
  for (let j = 0; j < todo.length; j++) {
    const { b } = todo[j];
    const k = keyOf(b);
    const label = bare((b.names && b.names[0]) || b.name);
    rowState[k] = 'busy';
    render();
    progress('', j / todo.length, 'Exporting ' + (j + 1) + ' of ' + todo.length, label);
    await new Promise((r) => setTimeout(r, 60));   // let the panel paint before Premiere freezes
    while (fs.existsSync(numbered(dir, base, num))) num++;
    const out = numbered(dir, base, num++);
    const t1 = Date.now();
    const res = parse(await evalES('pc_export(' + [seqId, b.start, b.end, out, presetPath].map((x) => JSON.stringify(String(x))).join(',') + ')'));
    const good = !res.error && res.exists;
    log((good ? 'ok ' : 'FAIL ') + out + ' ' + ((Date.now() - t1) / 1000).toFixed(1) + ' s, span ' + b.start + '-' + b.end +
        ' (' + dur(b).toFixed(3) + ' s), Premiere in/out ' + res.in + '-' + res.out + ', ' + (res.error || res.result));
    rowState[k] = good ? 'done' : 'fail';
    if (good) ok++;
    else {
      fails.push(label + ': ' + (res.error || res.result || 'no file written'));
      if (res.error && /sequence changed/.test(res.error)) break;
    }
  }

  if (io && !io.error) await evalES('pc_restoreIO(' + JSON.stringify(io.in) + ',' + JSON.stringify(io.out) + ')');
  clearInterval(tick);
  $('elapsed').textContent = clock(Date.now() - t0);
  busy = false;
  lastExportDir = dir;
  result = { todo, selSig: selSig() };
  if (!fails.length) progress('done', 1, plural(ok, 'clip') + ' exported');
  else progress(ok ? 'warn' : 'failed', 1, ok ? plural(ok, 'clip') + ' exported, ' + fails.length + ' failed' : 'Export failed');
  $('status').textContent = fails.join(' · ');
  $('openDir').hidden = !ok;
  render();
}

// ---- wiring ----
function pick(chooseDir, title, start, types) {
  const r = window.cep.fs.showOpenDialog(false, chooseDir, title, start || '', types || []);
  return (r && !r.err && r.data && r.data.length) ? toPath(r.data[0]) : '';
}
$('preset').onfocus = () => { presets = userPresets(); };   // a preset saved in Premiere meanwhile shows up
$('preset').onchange = (e) => {
  const v = e.target.value;
  if (v === '__browse') {
    const p = pick(false, 'Export preset (.epr)', presetPath ? path.dirname(presetPath) : '', ['epr']);
    if (p) presetPath = p;
  } else if (v) {
    presetPath = v;
  }
  settings.preset = presetPath; saveSettings();
  render();
};
$('pickFolder').onclick = () => {
  if (busy) return;
  const p = pick(true, 'Save clips to', folderPath || defaultFolder());
  if (p) { folderPath = p; settings.folder = folderPath; saveSettings(); render(); }
};
$('go').onclick = exportAll;
// Premiere opens the folder itself: it's the app in front, so Windows lets Explorer come up on top
// (a window started from the panel's background process opens behind Premiere)
$('openDir').onclick = async () => {
  const dir = path.normalize(lastExportDir);
  const ok = await evalES('Folder(' + JSON.stringify(dir) + ').execute()');
  if (ok !== 'true') cp.spawn(MAC ? 'open' : 'explorer', [dir], { detached: true });
};

render();
refresh();
setInterval(refresh, 1500);
