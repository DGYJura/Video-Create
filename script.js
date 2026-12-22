import { FFmpeg } from 'https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/esm/index.js';
import { toBlobURL } from 'https://cdn.jsdelivr.net/npm/@ffmpeg/util@0.12.2/dist/esm/index.js';

const $ = id => document.getElementById(id);
const uid = () => Math.random().toString(36).slice(2, 9);
const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(b, n || 0));
let S = { assets: [], clips: [], overlays: [] };
try { S = JSON.parse(localStorage.so2) || S; } catch {}
let t = 0, playing = false, sel = '', boxes = [], drag = null, videoBox = null;

const asset = id => S.assets.find(a => a.id === id);
const json = () => JSON.stringify(S, (k, v) => (k === 'el' || k === 'file' ? undefined : v));
const autosave = () => { if (S.assets.length) localStorage.so2 = json(); };
setInterval(autosave, 10000);
addEventListener('beforeunload', autosave);

const ratio = () => ({ '16:9': 16 / 9, '9:16': 9 / 16, '4:3': 4 / 3, '1:1': 1 }[S.ratio || '16:9']);
const size = short => ratio() >= 1 ? [Math.round(short * ratio() / 2) * 2, short] : [short, Math.round(short / ratio() / 2) * 2];

function sequence() {
  let at = 0;
  const list = [];
  for (const c of S.clips) {
    const a = asset(c.assetId);
    if (!c.on || !a || a.hidden) continue;
    const dur = (c.out - c.in) / (c.speed || 1);
    list.push({ c, a, start: at, dur });
    at += dur;
  }
  return { list, total: at };
}
const current = () => {
  const { list } = sequence();
  return list.find(i => t < i.start + i.dur) || list[list.length - 1];
};

/* ===== ФАЙЛИ ===== */
function load(file, kind) {
  return new Promise((ok, fail) => {
    const el = document.createElement(kind === 'video' ? 'video' : kind === 'audio' ? 'audio' : 'img');
    el.onerror = fail;
    if (el.tagName === 'IMG') el.onload = () => ok(el);
    else { el.preload = 'auto'; el.onloadeddata = () => ok(el); }
    el.src = URL.createObjectURL(file);
  });
}
async function addFiles(files, kind) {
  for (const file of files) {
    try {
      const el = await load(file, kind);
      let a = S.assets.find(a => !a.el && a.name === file.name && a.kind === kind);
      if (a) { a.el = el; a.file = file; continue; }
      a = { id: uid(), kind, name: file.name, el, file, muted: false, hidden: false, duration: el.duration || 3 };
      S.assets.push(a);
      if (kind === 'video') S.clips.push({ id: uid(), assetId: a.id, in: 0, out: a.duration, on: true });
      else if (kind !== 'audio') addOverlay(a);
    } catch { alert('Не вдалося відкрити ' + file.name); }
  }
  render();
}
function addOverlay(a) {
  const icon = a.kind === 'icon';
  const n = S.overlays.filter(o => asset(o.assetId)?.kind === 'icon').length;
  const o = { id: uid(), assetId: a.id, x: icon ? .98 : .5, y: icon ? (n ? .2 : .03) : .5,
    size: icon ? .15 : .6, opacity: 1, start: icon ? 0 : t, end: icon ? sequence().total || 60 : t + 3 };
  S.overlays.push(o);
  sel = o.id;
}
function addText() {
  const text = prompt('Текст:');
  if (!text) return;
  const c = document.createElement('canvas'), g = c.getContext('2d');
  g.font = 'bold 90px sans-serif';
  c.width = g.measureText(text).width + 40; c.height = 120;
  Object.assign(g, { font: 'bold 90px sans-serif', textBaseline: 'middle', lineWidth: 10, fillStyle: '#fff' });
  g.strokeText(text, 20, 60); g.fillText(text, 20, 60);
  c.toBlob(b => addFiles([new File([b], `текст-${uid()}.png`, { type: 'image/png' })], 'image'));
}
function pick(accept, fn) {
  const i = Object.assign(document.createElement('input'), { type: 'file', accept });
  i.onchange = () => fn(i.files[0]);
  i.click();
}

/* ===== МОНТАЖ ===== */
function split() {
  const i = current(); if (!i) return;
  const at = i.c.in + (t - i.start) * (i.c.speed || 1);
  if (at - i.c.in < .1 || i.c.out - at < .1) return;
  S.clips.splice(S.clips.indexOf(i.c) + 1, 0, { ...i.c, id: uid(), in: at });
  i.c.out = at;
  render();
}
function mark(edge) {
  const i = current(); if (!i) return;
  const at = i.c.in + (t - i.start) * (i.c.speed || 1);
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
function duplicate() {
  const c = S.clips.find(c => c.id === sel);
  if (!c) return;
  const copy = { ...c, id: uid() };
  S.clips.splice(S.clips.indexOf(c) + 1, 0, copy);
  sel = copy.id;
  render();
}
/* Розрізає іконку/фото на поточному часі й повертає другу частину */
function splitOverlay(o) {
  if (t <= o.start || t >= o.end) { alert('Поставте курсор усередині показу іконки'); return; }
  const next = { ...o, id: uid(), start: t };
  o.end = t;
  S.overlays.push(next);
  sel = next.id;
  return next;
}
const play = () => { if (!playing && t >= sequence().total) t = 0; playing = !playing; };

/* ===== ІНТЕРФЕЙС ===== */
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
    const b = button($('timeline'), `${a.name.slice(0, 10)} ${((c.out - c.in) / (c.speed || 1)).toFixed(1)}с`, () => {
      sel = c.id;
      t = sequence().list.find(i => i.c === c)?.start ?? t;
      render();
    }, `clip ${sel === c.id ? 'sel' : ''} ${c.on ? '' : 'off'}`);
    b.style.cssText = `width:${(c.out - c.in) * 12}px;touch-action:none;background:hsl(${S.assets.indexOf(a) * 110 + 210} 50% 40%)`;
  }
  for (const o of S.overlays)
    button($('timeline'), `🖼 ${asset(o.assetId).name.slice(0, 10)} ${o.start.toFixed(1)}–${o.end.toFixed(1)}`,
      () => { sel = o.id; t = o.start; render(); }, sel === o.id ? 'sel' : '');
}
function field(label, type, value, set, min, max) {
  const l = document.createElement('label');
  const r = Object.assign(document.createElement('input'), { type, min, max, step: type === 'range' ? .01 : .1 });
  r.value = +value.toFixed(2);
  if (type === 'range') r.oninput = () => { set(+r.value); timeline(); };
  else { r.style.width = '70px'; r.onchange = () => { set(+r.value); render(); }; }
  l.append(label + ' ', r);
  $('props').append(l);
}
function render() {
  $('list').replaceChildren();
  for (const a of S.assets) {
    const d = document.createElement('div');
    d.className = 'item';
    d.textContent = a.name + (a.el ? ' ' : ' (додайте файл ще раз) ');
    if (a.kind === 'video') button(d, a.muted ? '🔇' : '🔊', () => { a.muted = !a.muted; render(); });
    else if (a.kind !== 'audio') button(d, 'Накласти', () => { addOverlay(a); render(); });
    if (a.kind === 'image') button(d, 'Окремим кадром', () => {
      S.clips.unshift({ id: uid(), assetId: a.id, in: 0, out: 3, on: true });
      S.overlays = S.overlays.filter(o => o.assetId !== a.id);
      sel = S.clips[0].id; t = 0; render();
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
  $('ratio').value = S.ratio || '16:9';
  [canvas.width, canvas.height] = size(720);
  canvas.style.maxWidth = ratio() < 1 ? '360px' : '900px';
  const p = $('props');
  p.replaceChildren();
  const c = S.clips.find(x => x.id === sel), o = S.overlays.find(x => x.id === sel);
  if (c) {
    const a = asset(c.assetId);
    if (a.kind === 'video') field('Швидкість', 'number', c.speed || 1, v => c.speed = clamp(v, .25, 4), .25, 4);
    else field('Тривалість, с', 'number', c.out, v => c.out = clamp(v, .5, 600), .5, 600);
    field('Масштаб', 'range', c.zoom || 1, v => c.zoom = v, .5, 3);
    button(p, 'Заповнити кадр', () => {
      const el = a.el; if (!el) return;
      const w = (el.videoWidth || el.width) / (el.videoHeight || el.height);
      c.zoom = Math.max(w / ratio(), ratio() / w); c.px = c.py = .5; render();
    });
    button(p, 'Вписати', () => { c.zoom = 1; c.px = c.py = .5; render(); });
    button(p, c.on ? 'Вимкнути' : 'Увімкнути', () => { c.on = !c.on; render(); });
  }
  if (o) {
    field('З, с', 'number', o.start, v => { const len = o.end - o.start; o.start = Math.max(0, v); o.end = o.start + len; }, 0);
    field('Тривалість, с', 'number', o.end - o.start, v => o.end = o.start + Math.max(.1, v), .1);
    button(p, 'На все відео', () => { o.start = 0; o.end = sequence().total; render(); });
    button(p, 'Сховати з курсора на 3 с', () => {
      const next = splitOverlay(o); if (!next) return;
      next.start += 3;
      if (next.start >= next.end) S.overlays = S.overlays.filter(x => x !== next);
      render();
    });
    button(p, 'Змінити картинку з курсора', () => pick('image/*', async file => {
      if (t <= o.start || t >= o.end) return alert('Поставте курсор усередині показу іконки');
      const el = await load(file, 'icon');
      const a = { id: uid(), kind: 'icon', name: file.name, el, file, hidden: false };
      S.assets.push(a);
      splitOverlay(o).assetId = a.id;
      render();
    }));
    button(p, 'Показати ще раз тут', () => {
      const copy = { ...o, id: uid(), start: t, end: t + (o.end - o.start) };
      S.overlays.push(copy); sel = copy.id; render();
    });
    field('Розмір', 'range', o.size, v => o.size = v, .03, 1);
    field('Прозорість', 'range', o.opacity, v => o.opacity = v, .1, 1);
  }
}

/* ===== ПРЕВ'Ю ===== */
const canvas = $('view'), ctx = canvas.getContext('2d');
let last = performance.now();
function frame(now) {
  const dt = (now - last) / 1000; last = now;
  const i = current(), total = sequence().total, W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  for (const a of S.assets) if (a.kind === 'video' && a !== i?.a) a.el?.pause();
  videoBox = null;
  if (i?.a.el) {
    const el = i.a.el, c = i.c, speed = c.speed || 1;
    if (i.a.kind === 'video') {
      const want = c.in + (t - i.start) * speed;
      el.muted = i.a.muted;
      el.playbackRate = speed;
      if (playing) {
        if (el.paused || Math.abs(el.currentTime - want) > .3 * Math.max(1, speed)) { el.currentTime = want; el.play().catch(() => {}); }
        else if (!el.seeking) t = i.start + Math.max(0, el.currentTime - c.in) / speed;
        if (el.currentTime >= c.out - .03 || el.ended) t = i.start + i.dur + .001;
      } else {
        el.pause();
        if (!el.seeking && Math.abs(el.currentTime - want) > .03) el.currentTime = want;
      }
    } else if (playing) t += dt;
    const w = el.videoWidth || el.width, h = el.videoHeight || el.height;
    const k = Math.min(W / w, H / h) * (c.zoom || 1);
    if (w) {
      videoBox = { c, fw: W - w * k, fh: H - h * k };
      ctx.drawImage(el, videoBox.fw * (c.px ?? .5), videoBox.fh * (c.py ?? .5), w * k, h * k);
    }
  }
  if (playing && t >= total) { t = total; playing = false; }
  const music = S.assets.find(a => a.kind === 'audio' && !a.hidden)?.el;
  if (music) {
    if (playing && music.paused) { music.currentTime = t % music.duration; music.loop = true; music.volume = .4; music.play().catch(() => {}); }
    if (!playing) music.pause();
  }
  boxes = [];
  for (const o of S.overlays) {
    const a = asset(o.assetId);
    if (!a?.el || a.hidden || t < o.start || t >= o.end) continue;
    const w = W * o.size, h = w * a.el.height / a.el.width;
    const x = (W - w) * o.x, y = (H - h) * o.y;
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

/* Перетягування іконок і самого відео */
const point = e => {
  const r = canvas.getBoundingClientRect();
  return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height];
};
canvas.onpointerdown = e => {
  const [x, y] = point(e);
  const b = [...boxes].reverse().find(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  if (b) { drag = { o: b.o, x, y, ox: b.o.x, oy: b.o.y, fw: canvas.width - b.w, fh: canvas.height - b.h }; sel = b.o.id; }
  else if (videoBox) {
    const c = videoBox.c;
    drag = { c, x, y, ox: c.px ?? .5, oy: c.py ?? .5, fw: videoBox.fw, fh: videoBox.fh }; sel = c.id;
  } else return;
  canvas.setPointerCapture(e.pointerId);
  render();
};
canvas.onpointermove = e => {
  if (!drag) return;
  const [x, y] = point(e);
  const nx = Math.abs(drag.fw) > 1 ? clamp(drag.ox + (x - drag.x) / drag.fw) : drag.ox;
  const ny = Math.abs(drag.fh) > 1 ? clamp(drag.oy + (y - drag.y) / drag.fh) : drag.oy;
  if (drag.o) { drag.o.x = nx; drag.o.y = ny; }
  else { drag.c.px = nx; drag.c.py = ny; }
};
canvas.onpointerup = () => drag = null;

/* Перетягування сегментів */
let from = -1;
const clipIndex = el => [...$('timeline').querySelectorAll('.clip')].indexOf(el?.closest('.clip'));
$('timeline').onpointerdown = e => from = clipIndex(e.target);
addEventListener('pointerup', e => {
  const to = clipIndex(document.elementFromPoint(e.clientX, e.clientY));
  if (from >= 0 && to >= 0 && from !== to) {
    const [c] = S.clips.splice(from, 1);
    S.clips.splice(to, 0, c);
    sel = c.id;
    render();
  }
  from = -1;
});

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
  S = data; sel = ''; playing = false;
  t = Math.min(t, sequence().total);
  render();
}

/* ===== ЕКСПОРТ ===== */
async function exportMP4() {
  const { list, total } = sequence();
  if (!list.length) throw new Error('Немає відео');
  if (S.assets.some(a => !a.hidden && !a.file)) throw new Error('Підключіть усі файли');
  const [short, fps] = $('quality').value.split('-').map(Number), [W, H] = size(short);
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
  const run = async args => { log = ''; if (await ff.exec(args)) throw new Error(log.slice(-300)); };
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
      const speed = c.speed || 1, z = c.zoom || 1, px = c.px ?? .5, py = c.py ?? .5;
      const args = a.kind === 'video'
        ? ['-ss', `${c.in}`, '-t', `${c.out - c.in}`, '-i', path[a.id]]
        : ['-loop', '1', '-t', `${dur}`, '-i', path[a.id]];
      let audio = false;
      if (a.kind === 'video' && !a.muted) {
        log = '';
        await ff.exec(['-i', path[a.id]]);
        audio = log.includes('Audio:');
      }
      const fc = [`[0:v]setpts=(PTS-STARTPTS)/${speed},scale=${Math.round(W * z)}:${Math.round(H * z)}:force_original_aspect_ratio=decrease:force_divisible_by=2,` +
        `crop=w='min(iw,${W})':h='min(ih,${H})':x='(iw-ow)*${px}':y='(ih-oh)*${py}',pad=${W}:${H}:x='(ow-iw)*${px}':y='(oh-ih)*${py}',setsar=1,fps=${fps}[v0]`];
      let k = 0;
      for (const o of S.overlays) {
        const f = Math.max(0, o.start - start), to = Math.min(dur, o.end - start);
        if (asset(o.assetId).hidden || to <= f) continue;
        args.push('-i', path[o.assetId]);
        k++;
        fc.push(`[${k}:v]scale=${Math.round(W * o.size)}:-1,format=rgba,colorchannelmixer=aa=${o.opacity}[o${k}]`);
        fc.push(`[v${k - 1}][o${k}]overlay=x=(W-w)*${o.x}:y=(H-h)*${o.y}:enable='between(t,${f},${to})'[v${k}]`);
      }
      if (!audio) args.push('-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo');
      const tempo = speed < .5 ? `atempo=0.5,atempo=${speed * 2}` : `atempo=${speed}`;
      await run([...args, '-filter_complex', fc.join(';'),
        '-map', `[v${k}]`, '-map', audio ? '0:a:0' : `${k + 1}:a`,
        ...(audio ? ['-af', tempo + ',apad'] : []), '-t', `${dur}`,
        '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-ar', '44100', '-ac', '2', `p${n}.mp4`]);
      parts += `file 'p${n}.mp4'\n`;
      $('progress').value = (start + dur) / total * .95;
    }
    await ff.writeFile('list.txt', parts);
    await run(['-f', 'concat', '-safe', '0', '-i', 'list.txt', '-c', 'copy', 'out.mp4']);
    let result = 'out.mp4';
    const music = S.assets.find(a => a.kind === 'audio' && !a.hidden);
    if (music) {
      await run(['-i', 'out.mp4', '-stream_loop', '-1', '-i', path[music.id], '-filter_complex',
        '[1:a]volume=0.4[m];[0:a][m]amix=inputs=2:duration=first:normalize=0[a]',
        '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-t', `${total}`, 'music.mp4']);
      result = 'music.mp4';
    }
    download(new Blob([await ff.readFile(result)], { type: 'video/mp4' }), 'so2-clip.mp4');
  } finally { ff.terminate(); }
}
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
}

/* ===== КНОПКИ ===== */
const header = document.querySelector('header'), bar = $('del').parentElement;
const ratioSelect = Object.assign(document.createElement('select'), { id: 'ratio', className: 'btn' });
for (const r of ['16:9', '9:16', '4:3', '1:1']) ratioSelect.add(new Option(r, r));
ratioSelect.onchange = () => { S.ratio = ratioSelect.value; render(); };
header.insertBefore(ratioSelect, $('quality'));
button(header, 'Додати текст', addText);
button(header, 'Додати музику', () => pick('audio/*', f => addFiles([f], 'audio')));
button(bar, '↶ Назад', () => restore(-1));
button(bar, '↷ Вперед', () => restore(1));
button(bar, 'Копія', duplicate);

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
  if (e.target.type === 'number') return;
  const ctrl = e.ctrlKey || e.metaKey;
  const step = d => () => { playing = false; t = clamp(t + d * (e.shiftKey ? 1 : 1 / 30), 0, sequence().total); };
  const act = ctrl
    ? { KeyZ: () => restore(e.shiftKey ? 1 : -1), KeyY: () => restore(1) }[e.code]
    : { Space: play, KeyS: split, KeyI: () => mark('in'), KeyO: () => mark('out'), KeyD: duplicate,
        Delete: remove, ArrowLeft: step(-1), ArrowRight: step(1) }[e.code];
  if (act) { e.preventDefault(); document.activeElement.blur(); act(); }
});
render();
requestAnimationFrame(frame);

/* ===== ТАЙМЛАЙН ЯК У CAPCUT ===== */
const css = document.createElement('style');
css.textContent = `
#seek{display:none}
#timeline{display:block;overflow-x:auto;background:#0f1115;border-radius:8px;padding:6px 0}
.tl{position:relative;min-width:100%;padding-bottom:6px;user-select:none}
.ruler{position:relative;height:24px;cursor:pointer;touch-action:none;border-bottom:1px solid #444}
.ruler span{position:absolute;font-size:11px;color:#999;border-left:1px solid #555;padding-left:3px;height:100%}
.track{position:relative;height:38px;margin-top:5px}
.track.video{height:58px}
.blk{position:absolute;top:0;bottom:0;box-sizing:border-box;border:2px solid transparent;border-radius:5px;overflow:hidden;white-space:nowrap;font-size:12px;padding:4px 10px;cursor:grab;touch-action:none}
.blk.sel{border-color:#f2a93b}
.blk i{position:absolute;top:0;bottom:0;width:8px;background:#fff6;cursor:ew-resize}
.blk i.l{left:0}.blk i.r{right:0}
.cut{position:absolute;top:18px;bottom:0;width:2px;margin-left:-1px;background:#000;pointer-events:none;z-index:2}
.cut::before{content:'';position:absolute;top:-4px;left:-5px;width:10px;height:10px;border-radius:50%;background:#000;border:1px solid #fff}
.head,.drop{position:absolute;top:0;bottom:0;width:2px;background:#fff;pointer-events:none;z-index:3}
.drop{background:#f2a93b;width:4px}`;
document.head.append(css);

let pps = 0, act = null, inner, head;
const el = (parent, cls, left, width) => {
  const d = document.createElement('div');
  d.className = cls;
  if (left !== undefined) d.style.left = left * pps + 'px';
  if (width !== undefined) d.style.width = Math.max(width * pps, 8) + 'px';
  parent.append(d);
  return d;
};
const fit = () => ($('timeline').clientWidth - 40) / (sequence().total || 10);
const timeAt = e => Math.max(0, (e.clientX - inner.getBoundingClientRect().left) / pps);

function block(track, start, dur, text, color, id, type) {
  const b = el(track, 'blk' + (sel === id ? ' sel' : ''), start, dur);
  b.textContent = text;
  b.style.background = color;
  b.dataset.id = id;
  b.dataset.type = type;
  for (const side of ['l', 'r']) el(b, side).outerHTML = `<i class="${side}"></i>`;
}

timeline = function () {
  const box = $('timeline'), scroll = box.scrollLeft, total = sequence().total;
  if (!pps) pps = fit();
  box.replaceChildren();
  inner = el(box, 'tl');
  inner.style.width = (total * pps + 40) + 'px';

  const ruler = el(inner, 'ruler');
  const gap = [1, 2, 5, 10, 30, 60, 120].find(s => s * pps >= 60) || 300;
  for (let s = 0; s <= total; s += gap)
    el(ruler, '', undefined, undefined).outerHTML = `<span style="left:${s * pps}px">${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</span>`;

  const video = el(inner, 'track video'), cuts = [];
  let at = 0;
  for (const c of S.clips) {
    const a = asset(c.assetId); if (!a) continue;
    const on = c.on && !a.hidden, dur = on ? (c.out - c.in) / (c.speed || 1) : 0;
    block(video, at, dur, on ? `${a.name.slice(0, 14)} ${dur.toFixed(1)}с` : '⊘',
      `hsl(${S.assets.indexOf(a) * 110 + 210} 50% 40%)`, c.id, 'clip');
    if (at > 0) cuts.push(at);
    at += dur;
  }
  for (const o of S.overlays) {
    const a = asset(o.assetId);
    block(el(inner, 'track'), o.start, o.end - o.start, a.name.slice(0, 20), '#6b4c9a', o.id, 'over');
  }
  for (const x of cuts) el(inner, 'cut', x);
  head = el(inner, 'head', t);
  box.scrollLeft = scroll;
};

/* Прилипання до курсора та місць розрізу */
function snap(v) {
  const points = [0, t, ...sequence().list.map(i => i.start + i.dur)];
  return points.find(p => Math.abs(p - v) * pps < 8) ?? v;
}

$('timeline').onpointerdown = e => {
  const b = e.target.closest('.blk');
  if (e.target.closest('.ruler')) { playing = false; t = clamp(timeAt(e), 0, sequence().total); act = { type: 'seek' }; return; }
  if (!b) return;
  const type = b.dataset.type;
  const obj = (type === 'clip' ? S.clips : S.overlays).find(x => x.id === b.dataset.id);
  sel = obj.id;
  playing = false;
  act = { type, obj, orig: { ...obj }, x: e.clientX, edge: e.target.tagName === 'I' ? e.target.className : '', moved: false };
  render();
};

addEventListener('pointermove', e => {
  if (!act) return;
  if (act.type === 'seek') { t = clamp(timeAt(e), 0, sequence().total); return; }
  if (Math.abs(e.clientX - act.x) > 5) act.moved = true;
  if (!act.moved) return;
  const { obj, orig, edge } = act, d = (e.clientX - act.x) / pps;
  if (act.type === 'over') {
    const len = orig.end - orig.start;
    if (edge === 'l') obj.start = clamp(snap(orig.start + d), 0, obj.end - .1);
    else if (edge === 'r') obj.end = Math.max(obj.start + .1, snap(orig.end + d));
    else { obj.start = Math.max(0, snap(orig.start + d)); obj.end = obj.start + len; }
    timeline();
  } else if (edge) {
    const a = asset(obj.assetId), s = d * (orig.speed || 1);
    if (a.kind !== 'video') obj.out = clamp(orig.out + (edge === 'l' ? -s : s), obj.in + .1, 600);
    else if (edge === 'l') obj.in = clamp(orig.in + s, 0, obj.out - .1);
    else obj.out = clamp(orig.out + s, obj.in + .1, a.duration);
    timeline();
  } else {
    inner.querySelector('.drop')?.remove();
    el(inner, 'drop', timeAt(e));
  }
});

/* Поставити шматок у будь-яке місце, навіть у середину іншого */
function place(c, time) {
  S.clips.splice(S.clips.indexOf(c), 1);
  for (const i of sequence().list) {
    if (time >= i.start + i.dur) continue;
    const index = S.clips.indexOf(i.c), local = time - i.start;
    if (local < .3) S.clips.splice(index, 0, c);
    else if (i.dur - local < .3) S.clips.splice(index + 1, 0, c);
    else {
      const at = i.c.in + local * (i.c.speed || 1);
      S.clips.splice(index + 1, 0, c, { ...i.c, id: uid(), in: at });
      i.c.out = at;
    }
    return;
  }
  S.clips.push(c);
}

addEventListener('pointerup', e => {
  if (!act) return;
  const a = act;
  act = null;
  if (a.type === 'seek') return;
  if (!a.moved) t = clamp(timeAt(e), 0, sequence().total);
  else if (a.type === 'clip' && !a.edge) place(a.obj, timeAt(e));
  render();
});
addEventListener('pointercancel', () => { act = null; render(); });

/* Розрізати: вибраний текст/фото або відео */
const splitVideo = split;
split = function () {
  const o = S.overlays.find(x => x.id === sel);
  if (o && t > o.start && t < o.end) { splitOverlay(o); render(); }
  else splitVideo();
};
$('split').onclick = () => split();

/* Масштаб */
const zoom = k => { pps = k ? clamp(pps * k, fit(), 200) : fit(); timeline(); };
button($('del').parentElement, '➖', () => zoom(1 / 1.5));
button($('del').parentElement, '➕', () => zoom(1.5));
button($('del').parentElement, 'Все відео', () => zoom());
$('timeline').addEventListener('wheel', e => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2);
}, { passive: false });

(function move() {
  if (head) head.style.left = t * pps + 'px';
  requestAnimationFrame(move);
})();
render();

/* ===== КАДРИ НА СТРІЧЦІ ===== */
const frames = new Map();
async function makeFrames(a) {
  const data = { step: Math.max(1, a.duration / 120), list: [] };
  frames.set(a.id, data);
  const v = document.createElement('video');
  v.muted = true;
  v.preload = 'auto';
  await new Promise(r => { v.onloadeddata = r; v.src = a.el.src; });
  const c = document.createElement('canvas');
  c.height = 54;
  c.width = Math.round(54 * v.videoWidth / v.videoHeight) || 96;
  for (let s = data.step / 2; s < a.duration; s += data.step) {
    await new Promise(r => { v.onseeked = r; v.currentTime = s; });
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    data.list.push(c.toDataURL('image/jpeg', .6));
    if (data.list.length % 10 === 0 && !act) timeline();
  }
  if (!act) timeline();
}

const plainTimeline = timeline;
timeline = function () {
  plainTimeline();
  for (const b of inner.querySelectorAll('.blk')) {
    if (b.dataset.type === 'over') {
      const o = S.overlays.find(x => x.id === b.dataset.id), a = asset(o.assetId);
      if (a.el) b.style.background = `url("${a.el.src}") left/auto 100% repeat-x #6b4c9a`;
    } else {
      const c = S.clips.find(x => x.id === b.dataset.id), a = asset(c.assetId);
      if (!a.el) continue;
      if (a.kind === 'video' && !frames.has(a.id)) makeFrames(a);
      const data = frames.get(a.id);
      const w = a.el.videoWidth || a.el.width, h = a.el.videoHeight || a.el.height;
      const tile = Math.max(30, 54 * w / h), width = parseFloat(b.style.width);
      const strip = document.createElement('div');
      strip.className = 'strip';
      for (let x = 0; x < width; x += tile) {
        const time = c.in + (x + tile / 2) / pps * (c.speed || 1);
        const src = a.kind === 'video' ? data?.list[Math.min(data.list.length - 1, Math.floor(time / data.step))] : a.el.src;
        const img = new Image();
        if (src) img.src = src;
        img.style.width = tile + 'px';
        strip.append(img);
      }
      b.prepend(strip);
    }
    const name = [...b.childNodes].find(n => n.nodeType === 3);
    if (name) {
      const span = document.createElement('span');
      span.textContent = name.textContent;
      name.replaceWith(span);
    }
  }
};

/* ===== ПРИЛИПАННЯ З ОБОХ БОКІВ ===== */
snap = function (v) {
  const points = [0, t, ...sequence().list.map(i => i.start + i.dur),
    ...S.overlays.filter(o => o.id !== act?.obj?.id).flatMap(o => [o.start, o.end])];
  const near = points.reduce((best, p) => Math.abs(p - v) < Math.abs(best - v) ? p : best);
  return Math.abs(near - v) * pps < 12 ? near : v;
};

/* ===== ШМАТОК СТАЄ ПЕРЕД АБО ПІСЛЯ ІНШОГО ===== */
const dropTarget = (c, time) => sequence().list.find(i => i.c !== c && time < i.start + i.dur / 2);
place = function (c, time) {
  const next = dropTarget(c, time);
  S.clips.splice(S.clips.indexOf(c), 1);
  S.clips.splice(next ? S.clips.indexOf(next.c) : S.clips.length, 0, c);
};

addEventListener('pointermove', e => {
  if (!act?.moved) return;
  if (act.type === 'clip' && !act.edge) {
    const next = dropTarget(act.obj, timeAt(e)), line = inner.querySelector('.drop');
    if (line) line.style.left = (next ? next.start : sequence().total) * pps + 'px';
  }
  if (act.type === 'over' && !act.edge) {
    const { obj, orig } = act, len = orig.end - orig.start;
    const raw = orig.start + (e.clientX - act.x) / pps;
    let start = snap(raw);
    if (start === raw) start = snap(raw + len) - len;
    obj.start = Math.max(0, start);
    obj.end = obj.start + len;
    timeline();
  }
});

/* ===== СТИЛЬ ===== */
const look = document.createElement('style');
look.textContent = `
header{position:sticky;top:0;z-index:10;background:#14171c;padding:8px 0;margin-top:0;border-bottom:1px solid #2a303a}
.btn{height:36px;font-size:14px;border:1px solid #353c48;border-radius:8px;box-sizing:border-box;transition:background .15s}
.btn:hover{background:#39414e}
.btn:active{transform:translateY(1px)}
.btn.main{border-color:#f2a93b}
.btn.main:hover{background:#ffbd57}
label.btn{display:inline-flex;align-items:center}
.danger{background:#4a2226;border-color:#7d333b}
input[type=number]{background:#1d2128;color:#eee;border:1px solid #353c48;border-radius:6px;padding:6px}
input[type=range]{accent-color:#f2a93b}
.item{border:1px solid #2a303a}
.item .btn{margin:6px 4px 0 0;height:30px}
#props{background:#1d2128;padding:8px;border-radius:8px}
#props:empty{display:none}
.blk span{position:relative;z-index:1;background:#000a;border-radius:4px;padding:1px 5px}
.blk i{z-index:2;background:#fffc}
.strip{position:absolute;inset:0;display:flex;overflow:hidden;pointer-events:none}
.strip img{height:100%;flex:none;object-fit:cover}`;
document.head.append(look);
$('del').classList.add('danger');
render();

/* ===== МІТКИ КІЛІВ ===== */
function toggleMark() {
  const i = current();
  if (!i || i.a.kind !== 'video') return;
  const at = i.c.in + (t - i.start) * (i.c.speed || 1);
  S.marks ||= [];
  const near = S.marks.find(m => m.assetId === i.a.id && Math.abs(m.at - at) < .5);
  if (near) S.marks = S.marks.filter(m => m !== near);
  else S.marks.push({ assetId: i.a.id, at });
  timeline();
}
function keepKills() {
  const inside = c => (S.marks || []).filter(m => m.assetId === c.assetId && m.at >= c.in && m.at <= c.out);
  if (!S.clips.some(c => inside(c).length)) return alert('Спершу позначте кіли клавішею M');
  S.clips = S.clips.flatMap(c => {
    if (asset(c.assetId).kind !== 'video') return [c];
    const ranges = [];
    for (const m of inside(c).sort((a, b) => a.at - b.at)) {
      const from = Math.max(c.in, m.at - +before.value), to = Math.min(c.out, m.at + +after.value);
      const prev = ranges[ranges.length - 1];
      if (prev && from <= prev[1]) prev[1] = to;
      else ranges.push([from, to]);
    }
    return ranges.map(([from, to]) => ({ ...c, id: uid(), in: from, out: to }));
  });
  sel = '';
  t = 0;
  playing = false;
  pps = 0;
  render();
}
const marklessTimeline = timeline;
timeline = function () {
  marklessTimeline();
  for (const i of sequence().list)
    for (const m of S.marks || [])
      if (m.assetId === i.a.id && m.at >= i.c.in && m.at <= i.c.out)
        el(inner, 'kill', i.start + (m.at - i.c.in) / (i.c.speed || 1));
};

/* ===== КНОПКИ ===== */
const tools = $('bar');
button(tools, '🔴 Кіл', toggleMark).title = 'M';
button(tools, '⚡ Залишити тільки кіли', keepKills);
function seconds(label, value) {
  const wrap = document.createElement('label');
  const input = Object.assign(document.createElement('input'), { type: 'number', className: 'num', min: 0, value });
  wrap.append(label + ' ', input);
  tools.append(wrap);
  return input;
}
const before = seconds('до, с', 5), after = seconds('після, с', 2);
button(tools, '⛶ Екран', () => canvas.requestFullscreen()).title = 'F';
button(document.querySelector('header'), '🆕 Новий', () => {
  if (!confirm('Почати новий проєкт?')) return;
  S.assets.forEach(a => a.el?.pause?.());
  S = { assets: [], clips: [], overlays: [] };
  delete localStorage.so2;
  sel = ''; t = 0; playing = false; pps = 0;
  render();
});

/* Стрічка одразу вміщує нове відео */
const baseAdd = addFiles;
addFiles = async function (files, kind) {
  if (kind === 'video') pps = 0;
  await baseAdd(files, kind);
};

/* Музика не збивається після перемотування */
(function syncMusic() {
  const m = S.assets.find(a => a.kind === 'audio' && !a.hidden)?.el;
  if (m && playing && !m.seeking && Math.abs(m.currentTime - t % m.duration) > .5) m.currentTime = t % m.duration;
  requestAnimationFrame(syncMusic);
})();

addEventListener('keydown', e => {
  if (e.target.type === 'number' || e.ctrlKey || e.metaKey) return;
  const cuts = [0, ...sequence().list.map(i => i.start + i.dur)];
  const action = {
    KeyM: toggleMark,
    KeyF: () => document.fullscreenElement ? document.exitFullscreen() : canvas.requestFullscreen(),
    ArrowUp: () => { playing = false; t = [...cuts].reverse().find(x => x < t - .05) ?? 0; },
    ArrowDown: () => { playing = false; t = cuts.find(x => x > t + .05) ?? t; }
  }[e.code];
  if (action) { e.preventDefault(); action(); }
});
render();

/* ===== ПІДКАЗКИ ===== */
const note = document.createElement('div');
note.style.cssText = 'position:fixed;left:50%;bottom:20px;transform:translateX(-50%);background:#f2a93b;color:#14171c;padding:10px 16px;border-radius:8px;z-index:100;font-weight:600';
note.hidden = true;
document.body.append(note);
let noteTimer;
const toast = text => {
  note.textContent = text;
  note.hidden = false;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => note.hidden = true, 3000);
};

/* ===== МІТКИ КІЛІВ ===== */
const baseMark = toggleMark;
toggleMark = function () {
  const i = current();
  if (!i || i.a.kind !== 'video') return toast('Поставте курсор на відео, а не на фото');
  const count = (S.marks || []).length;
  baseMark();
  toast((S.marks.length > count ? '🔴 Кіл позначено' : 'Мітку прибрано') + `. Всього: ${S.marks.length}`);
};
[...$('bar').children].find(b => b.textContent === '🔴 Кіл').onclick = () => toggleMark();

/* ===== НІКИ ТА ІКОНКИ ===== */
const loading = new Set();
const readImage = src => new Promise(r => { const img = new Image(); img.onload = () => r(img); img.src = src; });
async function loadData(a) {
  loading.add(a.id);
  const blob = await (await fetch(a.data)).blob();
  a.file = new File([blob], a.name, { type: 'image/png' });
  a.el = await load(a.file, 'icon');
  loading.delete(a.id);
  render();
}
async function makeTag(video) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  const font = 'bold 56px sans-serif', left = video.icon ? 120 : 20;
  g.font = font;
  c.width = g.measureText(video.nick || '').width + left + 20;
  c.height = 110;
  if (video.icon) {
    const img = await readImage(video.icon);
    g.save(); g.beginPath(); g.arc(55, 55, 50, 0, Math.PI * 2); g.clip();
    g.drawImage(img, 5, 5, 100, 100);
    g.restore();
  }
  Object.assign(g, { font, textBaseline: 'middle', lineWidth: 8, fillStyle: '#fff' });
  g.strokeText(video.nick || '', left, 55);
  g.fillText(video.nick || '', left, 55);
  const a = { id: uid(), kind: 'icon', name: `нік-${video.nick || 'іконка'}.png`, data: c.toDataURL(), hidden: false };
  S.assets = S.assets.filter(x => x.id !== video.tagId);
  S.overlays = S.overlays.filter(o => o.assetId !== video.tagId);
  S.assets.push(a);
  video.tagId = a.id;
  await loadData(a);
}
function setNick(a) {
  const nick = prompt('Нік гравця (наприклад b1t):', a.nick || '');
  if (nick === null) return;
  a.nick = nick.trim();
  makeTag(a);
}
const setIcon = a => pick('image/*', async file => {
  const url = URL.createObjectURL(file), img = await readImage(url);
  const c = document.createElement('canvas');
  c.width = c.height = 100;
  const side = Math.min(img.width, img.height);
  c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 100, 100);
  a.icon = c.toDataURL();
  URL.revokeObjectURL(url);
  makeTag(a);
});
/* Нік сам з'являється на всіх шматках свого відео */
setInterval(() => {
  S.assets.filter(a => a.data && !a.el && !loading.has(a.id)).forEach(loadData);
  if (act || drag) return;
  const want = sequence().list.filter(i => i.a.tagId && asset(i.a.tagId)).map(i => ({
    id: 'auto' + i.c.id, assetId: i.a.tagId, x: .98, y: .03, size: .22, opacity: 1,
    start: i.start, end: i.start + i.dur, auto: true
  }));
  if (JSON.stringify(S.overlays.filter(o => o.auto)) === JSON.stringify(want)) return;
  S.overlays = [...S.overlays.filter(o => !o.auto), ...want];
  render();
}, 400);

/* ===== ДВА ЕКРАНИ ОДНОГО МАТЧУ ===== */
const timeInSource = i => i.c.in + (t - i.start) * (i.c.speed || 1);
function setSync(a) {
  const i = current();
  if (!i || i.a !== a) return toast('Спершу клацніть на стрічці по шматку цього відео');
  a.sync = timeInSource(i);
  toast('🔗 Момент запам’ятано. Тепер знайдіть його ж у другому відео');
  render();
}
function otherScreen(add) {
  const i = current();
  if (!i || i.a.kind !== 'video') return;
  const b = S.assets.find(a => a.kind === 'video' && a !== i.a);
  if (!b) return toast('Додайте друге відео');
  if (i.a.sync === undefined || b.sync === undefined) return toast('Спершу натисніть «🔗 Той самий момент» на обох відео');
  const shift = b.sync - i.a.sync;
  const from = Math.max(0, i.c.in + shift), to = Math.min(b.duration, i.c.out + shift);
  if (to - from < .1) return toast('У другому відео цього моменту немає');
  const copy = { ...i.c, id: uid(), assetId: b.id, in: from, out: to };
  S.clips.splice(S.clips.indexOf(i.c) + (add ? 1 : 0), add ? 0 : 1, copy);
  sel = copy.id;
  if (add) t = i.start + i.dur;
  render();
}
function matchOrder() {
  if (!S.assets.some(a => a.sync !== undefined)) return toast('Спершу синхронізуйте відео кнопкою 🔗');
  const key = c => { const a = asset(c.assetId); return a.sync === undefined ? -1e9 : c.in - a.sync; };
  S.clips.sort((x, y) => key(x) - key(y));
  t = 0;
  render();
}

/* Кнопки біля кожного відео */
const baseRender = render;
render = function () {
  baseRender();
  [...$('list').children].forEach((row, n) => {
    const a = S.assets[n];
    if (a.data) row.hidden = true;
    if (a.kind !== 'video') return;
    row.append(document.createElement('br'));
    button(row, a.nick ? `✏️ ${a.nick}` : '✏️ Нік', () => setNick(a));
    button(row, a.icon ? '👤 ✓' : '👤 Іконка', () => setIcon(a));
    button(row, a.sync === undefined ? '🔗 Той самий момент' : `🔗 ✓ ${a.sync.toFixed(1)}с`, () => setSync(a));
  });
};
const tagTimeline = timeline;
timeline = function () {
  tagTimeline();
  inner.querySelectorAll('.blk[data-id^="auto"]').forEach(b => b.parentElement.remove());
};

/* ===== ДОПОМОГА ===== */
const help = document.createElement('dialog');
help.style.cssText = 'background:#1d2128;color:#eee;border:1px solid #353c48;border-radius:12px;max-width:560px;line-height:1.6';
help.innerHTML = `<h3>Як монтувати швидко</h3>
<ol>
<li>Додайте своє відео і відео друга.</li>
<li>Біля кожного вкажіть нік та іконку.</li>
<li>Знайдіть один і той самий момент (наприклад старт раунду) в обох і натисніть 🔗.</li>
<li>На кілах натискайте M, потім «⚡ Залишити тільки кіли».</li>
<li>«📐 По порядку матчу» розставить шматки за часом.</li>
<li>V покаже цей самий момент з екрана друга.</li>
</ol>
<p><b>Пробіл</b> грати/пауза<br><b>S</b> розрізати<br><b>M</b> позначити кіл<br><b>V</b> інший екран<br>
<b>I / O</b> почати / закінчити шматок тут<br><b>Delete</b> видалити<br><b>D</b> копія<br>
<b>Ctrl+Z / Ctrl+Y</b> назад / вперед<br><b>← →</b> один кадр<br><b>↑ ↓</b> між розрізами<br>
<b>F</b> на весь екран<br><b>H</b> ця підказка</p>`;
button(help, 'Зрозуміло', () => help.close(), 'main');
document.body.append(help);
button($('bar'), '🔄 Інший екран', () => otherScreen(false)).title = 'V';
button($('bar'), '➕ З обох екранів', () => otherScreen(true)).title = 'Додати цей момент з другого відео після поточного';
button($('bar'), '📐 По порядку матчу', matchOrder);
button($('bar'), '❓ Допомога', () => help.showModal()).title = 'H';
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.target.type === 'number') return;
  if (e.code === 'KeyV') otherScreen(false);
  if (e.code === 'KeyH') help.showModal();
});
if (!localStorage.so2help) { help.showModal(); localStorage.so2help = 1; }
render();

/* ===== КОЛЬОРИ, НІКИ, КІЛИ ===== */
const extra = document.createElement('style');
extra.textContent = `
.blk[data-type=clip]{border-width:4px}
.blk.sel{border-color:#ffd60a!important}
.tint{position:absolute;inset:0;opacity:.28;pointer-events:none}
.zone{position:absolute;top:29px;height:12px;background:#ff3b3bb0;border:1px solid #fff;border-radius:3px;z-index:3;pointer-events:none}`;
document.head.append(extra);

const videoColor = a => ['#2f80ed', '#e5484d', '#30a46c'][S.assets.filter(x => x.kind === 'video').indexOf(a) % 3];

/* Моє відео синє, друга червоне, на стрічці видно тривалість кіла */
const colorTimeline = timeline;
timeline = function () {
  colorTimeline();
  for (const b of inner.querySelectorAll('.blk[data-type=clip]')) {
    const c = S.clips.find(x => x.id === b.dataset.id), a = asset(c.assetId);
    if (a.kind !== 'video') continue;
    b.style.borderColor = videoColor(a);
    const tint = document.createElement('div');
    tint.className = 'tint';
    tint.style.background = videoColor(a);
    b.append(tint);
  }
  for (const i of sequence().list)
    for (const m of S.marks || []) {
      if (m.assetId !== i.a.id || m.at < i.c.in || m.at > i.c.out) continue;
      const speed = i.c.speed || 1;
      const from = Math.max(i.c.in, m.at - +before.value), to = Math.min(i.c.out, m.at + +after.value);
      el(inner, 'zone', i.start + (from - i.c.in) / speed, (to - from) / speed);
    }
};
before.onchange = after.onchange = () => timeline();

/* Нік та іконку можна рухати й міняти розмір */
const oldTag = makeTag;
makeTag = async function (v) {
  v.tagId = v.badge;
  await oldTag(v);
  if (v.tagId) { v.badge = v.tagId; delete v.tagId; }
};
setInterval(() => {
  if (act || drag || holding) return;
  let changed = false;
  for (const a of S.assets) if (a.tagId) { a.badge = a.tagId; delete a.tagId; changed = true; }
  const want = sequence().list.filter(i => i.a.badge && asset(i.a.badge)).map(i => ({
    id: 'auto' + i.c.id, assetId: i.a.badge, x: i.a.bx ?? .98, y: i.a.by ?? .03, size: i.a.bs ?? .22,
    opacity: 1, start: i.start, end: i.start + i.dur, badge: true
  }));
  if (!changed && JSON.stringify(S.overlays.filter(o => o.badge)) === JSON.stringify(want)) return;
  S.overlays = [...S.overlays.filter(o => !o.badge && !o.auto), ...want];
  render();
}, 300);
/* Після перетягування мишкою позиція запам'ятовується */
addEventListener('pointerup', () => {
  if (!drag?.o?.badge) return;
  const v = S.assets.find(a => a.badge === drag.o.assetId);
  if (v) { v.bx = drag.o.x; v.by = drag.o.y; }
}, true);

const colorRender = render;
render = function () {
  colorRender();
  [...$('list').children].forEach((row, n) => {
    const a = S.assets[n];
    if (a.kind !== 'video') return;
    row.style.borderLeft = `6px solid ${videoColor(a)}`;
    if (!a.badge) return;
    const label = document.createElement('label');
    const range = Object.assign(document.createElement('input'), { type: 'range', min: .08, max: .6, step: .01 });
    range.value = a.bs ?? .22;
    range.oninput = () => {
      a.bs = +range.value;
      S.overlays.filter(o => o.badge && o.assetId === a.badge).forEach(o => o.size = a.bs);
    };
    label.append(document.createElement('br'), 'Розмір ніка ', range);
    row.append(label);
    for (const [icon, x, y] of [['↖', .02, .03], ['↗', .98, .03], ['↙', .02, .97], ['↘', .98, .97]])
      button(row, icon, () => { a.bx = x; a.by = y; });
  });
};

/* Сповільнення на кілі */
function slowKill() {
  const i = current();
  if (!i || i.a.kind !== 'video') return;
  const now = timeInSource(i);
  const m = (S.marks || []).filter(m => m.assetId === i.a.id && m.at >= i.c.in && m.at <= i.c.out)
    .sort((x, y) => Math.abs(x.at - now) - Math.abs(y.at - now))[0];
  if (!m) return toast('У цьому шматку немає позначеного кіла');
  const c = i.c, speed = c.speed || 1;
  const from = Math.max(c.in, m.at - .6), to = Math.min(c.out, m.at + .4);
  const parts = [[c.in, from, speed], [from, to, .5], [to, c.out, speed]]
    .filter(p => p[1] - p[0] > .1)
    .map(([start, end, s]) => ({ ...c, id: uid(), in: start, out: end, speed: s }));
  S.clips.splice(S.clips.indexOf(c), 1, ...parts);
  render();
}
button($('bar'), '🐌 Повільний кіл', slowKill).title = 'K';
addEventListener('keydown', e => {
  if (!e.ctrlKey && !e.metaKey && e.target.type !== 'number' && e.code === 'KeyK') slowKill();
});
render();

/* ===== СКАЧУВАННЯ ===== */
const status = document.createElement('div');
status.style.cssText = 'position:fixed;top:60px;left:50%;transform:translateX(-50%);z-index:90;background:#1d2128;border:2px solid #f2a93b;border-radius:10px;padding:10px 18px;text-align:center';
status.hidden = true;
document.body.append(status);

/* Після експорту лишається кнопка, якщо файл не скачався сам */
const baseDownload = download;
download = function (blob, name) {
  baseDownload(blob, name);
  if (!blob.type.startsWith('video')) return;
  document.getElementById('ready')?.remove();
  const link = Object.assign(document.createElement('a'), {
    id: 'ready', className: 'btn main', href: URL.createObjectURL(blob), download: name,
    textContent: `⬇ Скачати відео (${(blob.size / 1048576).toFixed(1)} МБ)`
  });
  link.style.cssText = 'order:3;text-decoration:none';
  document.querySelector('header').append(link);
};

/* Швидкий запис: пише те, що видно на прев'ю */
let recorder = null, audioCtx, output, began = 0;
const wired = new WeakSet();
function record() {
  if (recorder) { playing = false; return; }
  if (!sequence().total) return toast('Немає відео');
  audioCtx ||= new AudioContext();
  output ||= audioCtx.createMediaStreamDestination();
  audioCtx.resume();
  for (const a of S.assets) {
    if (!a.el || (a.kind !== 'video' && a.kind !== 'audio') || wired.has(a.el)) continue;
    const source = audioCtx.createMediaElementSource(a.el);
    source.connect(output);
    source.connect(audioCtx.destination);
    wired.add(a.el);
  }
  const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...output.stream.getAudioTracks()]);
  const type = ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(x => MediaRecorder.isTypeSupported(x));
  const chunks = [];
  recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8e6 });
  recorder.ondataavailable = e => chunks.push(e.data);
  recorder.onstop = () => {
    download(new Blob(chunks, { type }), 'so2-clip.' + (type.includes('mp4') ? 'mp4' : 'webm'));
    recorder = null;
  };
  sel = ''; t = 0; playing = false;
  render();
  setTimeout(() => { recorder.start(1000); playing = true; }, 500);
}
const recordButton = button(document.querySelector('header'), '⏺ Швидкий запис', record);
recordButton.style.order = 2;

setInterval(() => {
  if (recorder?.state === 'recording' && !playing) recorder.stop();
  const exporting = $('export').disabled;
  if (!exporting && !recorder) { began = 0; status.hidden = true; return; }
  began ||= Date.now();
  const sec = Math.floor((Date.now() - began) / 1000);
  const clock = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  status.hidden = false;
  status.textContent = recorder
    ? `⏺ Запис ${t.toFixed(0)} / ${sequence().total.toFixed(0)} с. Не згортайте вкладку`
    : `⏳ Експорт ${Math.round($('progress').value * 100)}%, минуло ${clock}. Не закривайте вкладку`;
}, 300);
