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

/* ===== МІТКИ КІЛІВ (з тостами) ===== */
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
