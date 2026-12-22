import { FFmpeg } from 'https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/esm/index.js';
import { toBlobURL } from 'https://cdn.jsdelivr.net/npm/@ffmpeg/util@0.12.2/dist/esm/index.js';

const $ = id => document.getElementById(id);
const uid = () => Math.random().toString(36).slice(2, 9);
let S = { assets: [], clips: [], overlays: [] };
try { S = JSON.parse(localStorage.so2) || S; } catch {}
let t = 0, playing = false, sel = '', boxes = [], drag = null;

const asset = id => S.assets.find(a => a.id === id);
const json = () => JSON.stringify(S, (k, v) => (k === 'el' || k === 'file' ? undefined : v));
const autosave = () => { if (S.assets.length) localStorage.so2 = json(); };
setInterval(autosave, 10000);
addEventListener('beforeunload', autosave);

function sequence() {
  let at = 0;
  const list = [];
  for (const c of S.clips) {
    const a = asset(c.assetId);
    if (!c.on || !a || a.hidden) continue;
    list.push({ c, a, start: at, dur: c.out - c.in });
    at += c.out - c.in;
  }
  return { list, total: at };
}
const current = () => {
  const { list } = sequence();
  return list.find(i => t < i.start + i.dur) || list[list.length - 1];
};

/* Файли */
function load(file, kind) {
  return new Promise((ok, fail) => {
    const el = document.createElement(kind === 'video' ? 'video' : 'img');
    el.onerror = fail;
    if (kind === 'video') { el.preload = 'auto'; el.onloadeddata = () => ok(el); }
    else el.onload = () => ok(el);
    el.src = URL.createObjectURL(file);
  });
}
async function addFiles(files, kind) {
  for (const file of files) {
    try {
      const el = await load(file, kind);
      const old = S.assets.find(a => !a.el && a.name === file.name && a.kind === kind);
      if (old) { old.el = el; old.file = file; continue; }
      const a = { id: uid(), kind, name: file.name, el, file, muted: false, hidden: false,
        duration: kind === 'video' ? el.duration : 3 };
      S.assets.push(a);
      if (kind === 'video') S.clips.push({ id: uid(), assetId: a.id, in: 0, out: a.duration, on: true });
      else addOverlay(a);
    } catch { alert('Не вдалося відкрити ' + file.name); }
  }
  render();
}
function addOverlay(a) {
  const icon = a.kind === 'icon';
  const n = S.overlays.filter(o => asset(o.assetId)?.kind === 'icon').length;
  const o = { id: uid(), assetId: a.id, x: icon ? .98 : .5, y: icon ? (n ? .2 : .03) : .5,
    size: icon ? .1 : .5, opacity: 1, start: icon ? 0 : t, end: icon ? 3600 : t + 3 };
  S.overlays.push(o);
  sel = o.id;
}

/* Монтаж */
function split() {
  const i = current(); if (!i) return;
  const at = i.c.in + t - i.start;
  if (at - i.c.in < .1 || i.c.out - at < .1) return;
  S.clips.splice(S.clips.indexOf(i.c) + 1, 0, { ...i.c, id: uid(), in: at });
  i.c.out = at;
  render();
}
function mark(edge) {
  const i = current(); if (!i) return;
  const at = i.c.in + t - i.start;
  if (edge === 'in' ? i.c.out - at < .1 : at - i.c.in < .1) return;
  i.c[edge] = at;
  if (edge === 'in') t = i.start;
  sel = i.c.id;
  render();
}
function remove() {
  S.clips = S.clips.filter(c => c.id !== sel);
  S.overlays = S.overlays.filter(o => o.id !== sel);
  sel = '';
  render();
}
const play = () => { if (!playing && t >= sequence().total) t = 0; playing = !playing; };

/* Інтерфейс */
function button(parent, text, fn, cls = '') {
  const b = document.createElement('button');
  b.className = 'btn ' + cls;
  b.textContent = text;
  b.onclick = fn;
  parent.append(b);
  return b;
}
function timeline() {
  $('timeline').replaceChildren();
  for (const c of S.clips) {
    const a = asset(c.assetId); if (!a) continue;
    const b = button($('timeline'), `${a.name.slice(0, 10)} ${(c.out - c.in).toFixed(1)}с`, () => {
      sel = c.id;
      t = sequence().list.find(i => i.c === c)?.start ?? t;
      render();
    }, `clip ${sel === c.id ? 'sel' : ''} ${c.on ? '' : 'off'}`);
    b.style.width = (c.out - c.in) * 12 + 'px';
    b.style.background = `hsl(${S.assets.indexOf(a) * 110 + 210} 50% 40%)`;
  }
  for (const o of S.overlays)
    button($('timeline'), '🖼 ' + asset(o.assetId).name.slice(0, 12), () => { sel = o.id; render(); }, sel === o.id ? 'sel' : '');
}
function slider(label, obj, key, min, max) {
  const l = document.createElement('label');
  const r = Object.assign(document.createElement('input'), { type: 'range', min, max, step: .01 });
  r.value = obj[key];
  r.oninput = () => { obj[key] = +r.value; timeline(); };
  l.append(label, r);
  $('props').append(l);
}
function render() {
  $('list').replaceChildren();
  for (const a of S.assets) {
    const d = document.createElement('div');
    d.className = 'item';
    d.textContent = a.name + (a.el ? ' ' : ' (додайте файл ще раз) ');
    if (a.kind === 'video') button(d, a.muted ? '🔇' : '🔊', () => { a.muted = !a.muted; render(); });
    else button(d, 'Накласти', () => { addOverlay(a); render(); });
    if (a.kind === 'image') button(d, 'Інтро', () => {
      S.clips.unshift({ id: uid(), assetId: a.id, in: 0, out: 3, on: true });
      S.overlays = S.overlays.filter(o => o.assetId !== a.id);
      t = 0; render();
    });
    button(d, a.hidden ? '🙈' : '👁', () => { a.hidden = !a.hidden; render(); });
    button(d, '✕', () => {
      a.el?.pause?.();
      S.assets = S.assets.filter(x => x !== a);
      S.clips = S.clips.filter(c => c.assetId !== a.id);
      S.overlays = S.overlays.filter(o => o.assetId !== a.id);
      render();
    });
    $('list').append(d);
  }
  timeline();
  $('props').replaceChildren();
  const c = S.clips.find(x => x.id === sel), o = S.overlays.find(x => x.id === sel);
  if (c) {
    const move = d => {
      const i = S.clips.indexOf(c);
      if (S.clips[i + d]) [S.clips[i], S.clips[i + d]] = [S.clips[i + d], c];
      render();
    };
    button($('props'), '◀', () => move(-1));
    button($('props'), '▶', () => move(1));
    button($('props'), c.on ? 'Вимкнути' : 'Увімкнути', () => { c.on = !c.on; render(); });
  }
  if (o) {
    for (const [name, x, y] of [['↖', .02, .03], ['↗', .98, .03], ['↙', .02, .97], ['↘', .98, .97]])
      button($('props'), name, () => { o.x = x; o.y = y; render(); });
    const max = sequence().total || 10;
    o.end = Math.min(o.end, max);
    slider('Розмір', o, 'size', .03, 1);
    slider('Прозорість', o, 'opacity', .1, 1);
    slider('Поява', o, 'start', 0, max);
    slider('Зникнення', o, 'end', 0, max);
  }
}

/* Прев'ю */
const canvas = $('view'), ctx = canvas.getContext('2d');
let last = performance.now();
function frame(now) {
  const dt = (now - last) / 1000; last = now;
  const i = current(), total = sequence().total;
  ctx.clearRect(0, 0, 1280, 720);
  for (const a of S.assets) if (a.kind === 'video' && a !== i?.a) a.el?.pause();
  if (i?.a.el) {
    const el = i.a.el;
    if (i.a.kind === 'video') {
      const want = i.c.in + t - i.start;
      el.muted = i.a.muted;
      if (playing) {
        if (el.paused || Math.abs(el.currentTime - want) > .3) { el.currentTime = want; el.play().catch(() => {}); }
        else if (!el.seeking) t = i.start + Math.max(0, el.currentTime - i.c.in);
        if (el.currentTime >= i.c.out - .03 || el.ended) t = i.start + i.dur + .001;
      } else {
        el.pause();
        if (!el.seeking && Math.abs(el.currentTime - want) > .03) el.currentTime = want;
      }
    } else if (playing) t += dt;
    const w = el.videoWidth || el.width, h = el.videoHeight || el.height;
    const k = Math.min(1280 / w, 720 / h);
    if (w) ctx.drawImage(el, (1280 - w * k) / 2, (720 - h * k) / 2, w * k, h * k);
  }
  if (playing && t >= total) { t = total; playing = false; }
  boxes = [];
  for (const o of S.overlays) {
    const a = asset(o.assetId);
    if (!a?.el || a.hidden || t < o.start || t > o.end) continue;
    const w = 1280 * o.size, h = w * a.el.height / a.el.width;
    const x = (1280 - w) * o.x, y = (720 - h) * o.y;
    ctx.globalAlpha = o.opacity;
    ctx.drawImage(a.el, x, y, w, h);
    ctx.globalAlpha = 1;
    boxes.push({ o, x, y, w, h });
  }
  $('seek').max = total;
  $('seek').value = t;
  $('time').textContent = `${t.toFixed(1)} / ${total.toFixed(1)} с`;
  requestAnimationFrame(frame);
}

/* Перетягування іконок */
const point = e => {
  const r = canvas.getBoundingClientRect();
  return [(e.clientX - r.left) * 1280 / r.width, (e.clientY - r.top) * 720 / r.height];
};
canvas.onpointerdown = e => {
  const [px, py] = point(e);
  const b = [...boxes].reverse().find(b => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
  if (!b) return;
  drag = { ...b, dx: px - b.x, dy: py - b.y };
  sel = b.o.id;
  canvas.setPointerCapture(e.pointerId);
  render();
};
canvas.onpointermove = e => {
  if (!drag) return;
  const [px, py] = point(e), clamp = n => Math.max(0, Math.min(1, n || 0));
  drag.o.x = clamp((px - drag.dx) / (1280 - drag.w));
  drag.o.y = clamp((py - drag.dy) / (720 - drag.h));
};
canvas.onpointerup = () => drag = null;

/* Експорт */
async function exportMP4() {
  const { list, total } = sequence();
  if (!list.length) throw new Error('Немає відео');
  if (S.assets.some(a => !a.hidden && !a.file)) throw new Error('Підключіть усі файли');
  const [H, fps] = $('quality').value.split('-').map(Number), W = H * 16 / 9;
  const ff = new FFmpeg();
  let log = '';
  ff.on('log', e => log += e.message + '\n');
  const worker = 'import "https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/esm/worker.js";';
  const core = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core';
  await ff.load({
    classWorkerURL: URL.createObjectURL(new Blob([worker], { type: 'text/javascript' })),
    coreURL: await toBlobURL(core + '.js', 'text/javascript'),
    wasmURL: await toBlobURL(core + '.wasm', 'application/wasm')
  });
  try {
    const path = {};
    for (const a of S.assets) if (a.file) {
      const name = a.id + '.' + a.name.split('.').pop();
      await ff.createDir('/' + a.id);
      await ff.mount('WORKERFS', { blobs: [{ name, data: a.file }] }, '/' + a.id);
      path[a.id] = `/${a.id}/${name}`;
    }
    let parts = '';
    for (const [n, { c, a, start, dur }] of list.entries()) {
      const args = a.kind === 'video'
        ? ['-ss', `${c.in}`, '-t', `${dur}`, '-i', path[a.id]]
        : ['-loop', '1', '-t', `${dur}`, '-i', path[a.id]];
      let audio = false;
      if (a.kind === 'video' && !a.muted) {
        log = '';
        await ff.exec(['-i', path[a.id]]);
        audio = log.includes('Audio:');
      }
      const fc = [`[0:v]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps}[v0]`];
      let k = 0;
      for (const o of S.overlays) {
        const from = Math.max(0, o.start - start), to = Math.min(dur, o.end - start);
        if (asset(o.assetId).hidden || to <= from) continue;
        args.push('-i', path[o.assetId]);
        k++;
        fc.push(`[${k}:v]scale=${Math.round(W * o.size)}:-1,format=rgba,colorchannelmixer=aa=${o.opacity}[o${k}]`);
        fc.push(`[v${k - 1}][o${k}]overlay=x=(W-w)*${o.x}:y=(H-h)*${o.y}:enable='between(t,${from},${to})'[v${k}]`);
      }
      if (!audio) args.push('-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo');
      const code = await ff.exec([...args, '-filter_complex', fc.join(';'),
        '-map', `[v${k}]`, '-map', audio ? '0:a:0' : `${k + 1}:a`, '-t', `${dur}`,
        '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-ar', '44100', '-ac', '2', `p${n}.mp4`]);
      if (code) throw new Error(log.slice(-300));
      parts += `file 'p${n}.mp4'\n`;
      $('progress').value = (start + dur) / total;
    }
    await ff.writeFile('list.txt', parts);
    if (await ff.exec(['-f', 'concat', '-safe', '0', '-i', 'list.txt', '-c', 'copy', 'out.mp4'])) throw new Error(log.slice(-300));
    download(new Blob([await ff.readFile('out.mp4')], { type: 'video/mp4' }), 'so2-clip.mp4');
  } finally { ff.terminate(); }
}
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
}

/* Кнопки */
for (const [id, kind] of [['addVideo', 'video'], ['addPhoto', 'image'], ['addIcon', 'icon']])
  $(id).onchange = e => { addFiles([...e.target.files], kind); e.target.value = ''; };
document.ondragover = e => e.preventDefault();
document.ondrop = e => {
  e.preventDefault();
  addFiles([...e.dataTransfer.files].filter(f => f.type.startsWith('video')), 'video');
};
$('play').onclick = play;
$('split').onclick = split;
$('in').onclick = () => mark('in');
$('out').onclick = () => mark('out');
$('del').onclick = remove;
$('seek').oninput = e => t = +e.target.value;
$('save').onclick = () => download(new Blob([json()]), 'project.json');
$('open').onchange = async e => {
  try { S = JSON.parse(await e.target.files[0].text()); sel = ''; t = 0; render(); }
  catch { alert('Це не файл проєкту'); }
};
$('export').onclick = async () => {
  playing = false;
  $('export').disabled = true;
  $('progress').hidden = false;
  $('progress').value = 0;
  try { await exportMP4(); } catch (e) { alert('Помилка: ' + e.message); }
  $('export').disabled = false;
  $('progress').hidden = true;
};
addEventListener('keydown', e => {
  const act = { Space: play, KeyS: split, KeyI: () => mark('in'), KeyO: () => mark('out'), Delete: remove }[e.code];
  if (act && !e.ctrlKey && !e.metaKey) { e.preventDefault(); document.activeElement.blur(); act(); }
});
render();
requestAnimationFrame(frame);

/* ===== ПЕРЕТЯГУВАННЯ СЕГМЕНТІВ ===== */
const style = document.createElement('style');
style.textContent = '.clip{touch-action:none;cursor:grab;user-select:none}';
document.head.append(style);

let from = -1;
const clipIndex = el => [...$('timeline').querySelectorAll('.clip')].indexOf(el?.closest('.clip'));
$('timeline').addEventListener('pointerdown', e => from = clipIndex(e.target));
addEventListener('pointerup', e => {
  const to = clipIndex(document.elementFromPoint(e.clientX, e.clientY));
  if (from >= 0 && to >= 0 && from !== to) {
    const [c] = S.clips.splice(from, 1);
    S.clips.splice(to, 0, c);
    sel = c.id;
    t = sequence().list.find(i => i.c === c)?.start ?? t;
    render();
  }
  from = -1;
});
addEventListener('pointercancel', () => from = -1);

/* ===== НАЗАД / ВПЕРЕД ===== */
const cache = new Map();
let steps = [json()], pos = 0, holding = false;
addEventListener('pointerdown', () => holding = true, true);
addEventListener('pointerup', () => holding = false, true);
addEventListener('pointercancel', () => holding = false, true);

function commit() {
  S.assets.forEach(a => cache.set(a.id, a));
  const now = json();
  if (now === steps[pos]) return;
  steps = [...steps.slice(0, pos + 1), now].slice(-100);
  pos = steps.length - 1;
}
setInterval(() => { if (!holding) commit(); }, 300);

function restore(dir) {
  commit();
  if (!steps[pos + dir]) return;
  pos += dir;
  cache.forEach(a => a.el?.pause?.());
  const data = JSON.parse(steps[pos]);
  data.assets = data.assets.map(a => cache.has(a.id) ? Object.assign(cache.get(a.id), a) : a);
  S = data;
  sel = '';
  playing = false;
  t = Math.min(t, sequence().total);
  render();
}

/* ===== КОПІЯ СЕГМЕНТА ===== */
function duplicate() {
  const i = S.clips.findIndex(c => c.id === sel);
  if (i < 0) return;
  const copy = { ...S.clips[i], id: uid() };
  S.clips.splice(i + 1, 0, copy);
  sel = copy.id;
  render();
}

const bar = $('del').parentElement;
button(bar, '↶ Назад', () => restore(-1)).title = 'Ctrl+Z';
button(bar, '↷ Вперед', () => restore(1)).title = 'Ctrl+Y';
button(bar, 'Копія', duplicate).title = 'D';

/* ===== КЛАВІШІ ===== */
addEventListener('keydown', e => {
  const ctrl = e.ctrlKey || e.metaKey;
  let act;
  if (ctrl && e.code === 'KeyZ') act = () => restore(e.shiftKey ? 1 : -1);
  else if (ctrl && e.code === 'KeyY') act = () => restore(1);
  else if (!ctrl && e.code === 'KeyD') act = duplicate;
  else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') act = () => {
    const step = (e.shiftKey ? 1 : 1 / 30) * (e.code === 'ArrowLeft' ? -1 : 1);
    playing = false;
    t = Math.max(0, Math.min(sequence().total, t + step));
  };
  if (act) { e.preventDefault(); document.activeElement.blur(); act(); }
});
