/* ===== КАМЕРА ДРУГА В КУТОЧКУ ===== */
const CORNERS = [[0, 1], [1, 1], [0, 0], [1, 0]]; // знизу зліва, знизу справа, зверху зліва, зверху справа

/* Який шматок відео друга відповідає цьому шматку */
function pipInfo(c, a) {
  if (!c.pip || a.kind !== 'video' || a.sync === undefined) return null;
  const b = S.assets.find(x => x.kind === 'video' && x !== a && x.sync !== undefined && !x.hidden);
  if (!b?.el) return null;
  const shift = b.sync - a.sync;
  const from = Math.max(0, c.in + shift), to = Math.min(b.duration, c.out + shift);
  return to - from < .1 ? null : { b, shift, from, to, delay: from - (c.in + shift) };
}

function pipRect(c, W, H, vw, vh) {
  const w = Math.round(W * (W > H ? .32 : .48) / 2) * 2, h = Math.round(w * vh / vw / 2) * 2;
  const [cx, cy] = CORNERS[c.pipCorner || 0], gap = Math.round(W * .02);
  return [cx ? W - w - gap : gap, cy ? H - h - gap : gap, w, h];
}

const friendVideos = new Map();
function friendVideo(b) {
  let v = friendVideos.get(b.id);
  if (!v || v.src !== b.el.src) {
    v = Object.assign(document.createElement('video'), { muted: true, preload: 'auto', playsInline: true, src: b.el.src });
    friendVideos.set(b.id, v);
  }
  return v;
}

const frameBeforeDuo = frame;
frame = function (now) {
  frameBeforeDuo(now);
  const i = current(), pip = i && pipInfo(i.c, i.a);
  const v = pip && friendVideo(pip.b);
  friendVideos.forEach(x => { if (x !== v) x.pause(); });
  if (!v) return;
  const want = i.c.in + (t - i.start) * (i.c.speed || 1) + pip.shift;
  if (want < pip.from || want >= pip.to) return v.pause();
  v.playbackRate = i.c.speed || 1;
  if (playing) {
    if (v.paused || Math.abs(v.currentTime - want) > .3) { v.currentTime = want; v.play().catch(() => {}); }
  } else {
    v.pause();
    if (!v.seeking && Math.abs(v.currentTime - want) > .03) v.currentTime = want;
  }
  if (v.readyState < 2) return;
  const [x, y, w, h] = pipRect(i.c, canvas.width, canvas.height, v.videoWidth, v.videoHeight);
  ctx.drawImage(v, x, y, w, h);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 3;
  ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
};

/* Кнопки */
const chosen = () => S.clips.find(c => c.id === sel) || current()?.c;
function ready() {
  const videos = S.assets.filter(a => a.kind === 'video' && !a.hidden);
  if (videos.length < 2) return toast('Додайте друге відео (друга)'), false;
  if (videos.filter(a => a.sync !== undefined).length < 2) return toast('Спершу натисніть «🔗 Той самий момент» на обох відео'), false;
  return true;
}
button($('bar'), '📺 Друг у куточку', () => {
  const c = chosen();
  if (!c || !ready()) return;
  c.pip = !c.pip;
  toast(c.pip ? (pipInfo(c, asset(c.assetId)) ? 'Друга показано в куточку' : 'У друга цього моменту немає') : 'Куточок прибрано');
});
button($('bar'), '📺 У всіх шматках', () => {
  if (!ready()) return;
  const on = !S.clips.every(c => c.pip);
  S.clips.forEach(c => c.pip = on);
  toast(on ? 'Увімкнено всюди' : 'Вимкнено всюди');
});
button($('bar'), '↻ Інший кут', () => {
  const c = chosen();
  if (c) c.pipCorner = ((c.pipCorner || 0) + 1) % 4;
});
