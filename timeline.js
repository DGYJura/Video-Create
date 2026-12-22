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
