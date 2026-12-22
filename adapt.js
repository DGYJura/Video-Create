/* ===== АВТОПІДЛАШТУВАННЯ КАДРУ, ОЦІНКА МБ/ЧАСУ, ТЕЛЕФОН ===== */
const fitSelect = Object.assign(document.createElement('select'), { id: 'fit', className: 'btn' });
fitSelect.add(new Option('Розмите тло (все видно)', 'blur'));
fitSelect.add(new Option('Заповнити (обрізає краї)', 'fill'));
fitSelect.add(new Option('Чорні поля', 'contain'));
fitSelect.onchange = () => { S.fit = fitSelect.value; render(); };
header.insertBefore(fitSelect, $('quality'));

/* Кожен формат пам’ятає свій масштаб і положення */
function adaptClips() {
  const mode = S.fit || 'blur', key = (S.ratio || '16:9') + '|' + mode;
  for (const c of S.clips) {
    const el = asset(c.assetId)?.el;
    if (!el || c.fitFor === key) continue;
    if (c.fitFor) c.views = { ...c.views, [c.fitFor]: { zoom: c.zoom, px: c.px, py: c.py } };
    const saved = c.views?.[key];
    if (saved) Object.assign(c, saved);
    else if (c.fitFor || c.zoom === undefined) {
      const w = (el.videoWidth || el.width) / (el.videoHeight || el.height);
      c.zoom = mode === 'fill' ? Math.max(w / ratio(), ratio() / w) : 1;
      c.px = c.py = .5;
    }
    c.fitFor = key;
  }
}

/* Розмите тло: зменшуємо кадр і розтягуємо (працює і на iPhone) */
const blurSize = (W, H) => [Math.round(W / 40) * 2, Math.round(H / 40) * 2];
function needsBlur(c, a) {
  if ((S.fit || 'blur') !== 'blur') return false;
  const w = (a.el.videoWidth || a.el.width) / (a.el.videoHeight || a.el.height);
  return Math.abs(w - ratio()) > .02 || (c.zoom || 1) < 1;
}
const small = document.createElement('canvas');
const draw = ctx.drawImage.bind(ctx), wipe = ctx.clearRect.bind(ctx);
let firstDraw = false;
ctx.clearRect = (...args) => { firstDraw = true; wipe(...args); };
ctx.drawImage = (img, ...args) => {
  const i = firstDraw && current();
  firstDraw = false;
  if (i && img === i.a.el && needsBlur(i.c, i.a)) {
    const W = canvas.width, H = canvas.height;
    [small.width, small.height] = blurSize(W, H);
    const w = img.videoWidth || img.width, h = img.videoHeight || img.height;
    const k = Math.max(small.width / w, small.height / h);
    small.getContext('2d').drawImage(img, (small.width - w * k) / 2, (small.height - h * k) / 2, w * k, h * k);
    draw(small, 0, 0, W, H);
  }
  draw(img, ...args);
};

/* Приблизний розмір і час. Після першого експорту рахує по вашому пристрою */
const presets = { '720-30': [.6, 2, 1], '720-60': [.95, 3.5, 1.7], '1080-30': [1.2, 4.5, 2.2], '1080-60': [1.9, 8, 3.8] };
const estimate = Object.assign(document.createElement('span'), { id: 'estimate' });
header.insertBefore(estimate, $('export'));
const readStats = () => { try { return JSON.parse(localStorage.so2stats) || {}; } catch { return {}; } };
function saveStats(bytes, seconds) {
  const total = sequence().total, [mb, time] = presets[$('quality').value];
  try { localStorage.so2stats = JSON.stringify({ size: bytes / 1048576 / total / mb, time: seconds / total / time }); } catch {}
  showEstimate();
}
function showEstimate() {
  const total = sequence().total, k = readStats(), [mb, time] = presets[$('quality').value];
  const seconds = total * time * (k.time || 1);
  estimate.textContent = total ? `≈ ${Math.max(1, Math.round(total * mb * (k.size || 1)))} МБ · створення ≈ ${clock(seconds)}` : '';
}
$('quality').addEventListener('change', showEstimate);
setInterval(showEstimate, 500);

const renderBeforeAdapt = render;
render = function () {
  fitSelect.value = S.fit || 'blur';
  adaptClips();
  renderBeforeAdapt();
};

/* ===== ТЕЛЕФОН ===== */
const phone = document.createElement('style');
phone.textContent = `
#fit,#estimate{order:1}
#estimate{font-size:13px;color:var(--muted);white-space:nowrap}
@media(max-width:800px),(max-height:500px){
  body{height:auto;display:flex;padding:0 6px calc(12px + env(safe-area-inset-bottom))}
  main{display:contents}
  header,#bar{flex-wrap:nowrap;overflow-x:auto;justify-content:flex-start}
  header>*,#bar>*{flex:none;white-space:nowrap}
  header{order:-3}
  #progress{order:-2}
  #stage{order:-1;display:flex;justify-content:center;align-items:center;height:auto;flex:none;padding:0}
  #view{width:auto;height:auto;max-width:100%!important;max-height:68vh}
  #timeline{height:auto;min-height:170px}
  #props,#list{flex:none;margin-top:8px}
  .btn{height:44px}
  .blk i{width:16px}
}`;
document.head.append(phone);
render();
