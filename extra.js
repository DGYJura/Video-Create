/* ===== ІНТРО З ДВОМА НІКАМИ ===== */
const INTRO_SECONDS = 2.5;

async function drawIntro(title) {
  const [W, H] = size(720), c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = W; c.height = H;
  const back = g.createLinearGradient(0, 0, W, H);
  back.addColorStop(0, '#0d1017'); back.addColorStop(1, '#2a1a06');
  g.fillStyle = back; g.fillRect(0, 0, W, H);
  const players = S.assets.filter(a => a.kind === 'video').slice(0, 2), tall = H > W;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [n, p] of players.entries()) {
    const side = players.length < 2 ? .5 : n ? .73 : .27;
    const x = tall ? W / 2 : W * side, y = tall ? H * side : H / 2;
    if (p.icon) {
      const img = await readImage(p.icon);
      g.save(); g.beginPath(); g.arc(x, y - 60, 80, 0, Math.PI * 2); g.clip();
      g.drawImage(img, x - 80, y - 140, 160, 160);
      g.restore();
    }
    g.fillStyle = '#fff'; g.font = 'italic 800 64px sans-serif';
    g.fillText(p.nick || `Гравець ${n + 1}`, x, y + 75, tall ? W * .9 : W * .4);
  }
  g.fillStyle = '#ff9f1c'; g.font = 'italic 900 72px sans-serif';
  if (players.length > 1) g.fillText('&', W / 2, H / 2);
  g.font = 'bold 40px sans-serif';
  g.fillText(title, W / 2, H * .08, W * .9);
  return c.toDataURL('image/jpeg', .85);
}

async function setIntro(title) {
  const old = S.assets.find(a => a.intro !== undefined);
  const a = { id: uid(), kind: 'image', name: 'інтро.jpg', intro: title, shape: S.ratio || '16:9', data: await drawIntro(title), hidden: false };
  const clip = S.clips.find(c => c.assetId === old?.id);
  S.assets = S.assets.filter(x => x !== old);
  if (clip) Object.assign(clip, { assetId: a.id, fitFor: undefined, views: undefined, zoom: 1 });
  else S.clips.unshift({ id: uid(), assetId: a.id, in: 0, out: INTRO_SECONDS, on: true, zoom: 1 });
  S.assets.push(a);
  await loadData(a); // з features.js
}

button($('bar'), '🎬 Інтро', () => {
  if (!S.assets.some(a => a.kind === 'video')) return toast('Спершу додайте відео і впишіть ніки');
  const title = prompt('Напис зверху (можна лишити порожнім):', S.assets.find(a => a.intro !== undefined)?.intro ?? 'Standoff 2');
  if (title !== null) { t = 0; setIntro(title.trim()); }
});

/* Змінили формат: інтро перемальовується */
let redrawing = false;
setInterval(async () => {
  const a = S.assets.find(x => x.intro !== undefined);
  if (redrawing || !a || a.shape === (S.ratio || '16:9') || !S.clips.some(c => c.assetId === a.id)) return;
  redrawing = true;
  try { await setIntro(a.intro); } finally { redrawing = false; }
}, 500);

/* ===== ФАЙЛИ ЗАЛИШАЮТЬСЯ ПІСЛЯ ПЕРЕЗАВАНТАЖЕННЯ ===== */
const dbReady = new Promise((ok, fail) => {
  const r = indexedDB.open('so2files', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('files');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fail(r.error);
});
const store = async (mode, action) => {
  const db = await dbReady;
  return new Promise((ok, fail) => {
    const tx = db.transaction('files', mode), r = action(tx.objectStore('files'));
    tx.oncomplete = () => ok(r.result);
    tx.onabort = tx.onerror = () => fail(tx.error);
  });
};
const stored = new Set();
function keepFiles() {
  for (const a of S.assets) {
    if (!a.file || a.data || stored.has(a.id)) continue;
    stored.add(a.id);
    store('readwrite', s => s.put(a.file, a.id))
      .catch(() => toast(`Мало місця в браузері: «${a.name}» після перезавантаження треба додати знову`));
  }
}
(async () => {
  try {
    for (const key of await store('readonly', s => s.getAllKeys())) {
      const a = asset(key);
      if (!a) { await store('readwrite', s => s.delete(key)); continue; }
      stored.add(key);
      if (a.el) continue;
      const file = await store('readonly', s => s.get(key));
      a.el = await load(file, a.kind);
      a.file = file;
      render();
    }
  } catch (e) { console.warn('Не вдалося відновити файли', e); }
  setInterval(keepFiles, 1000);
})();
