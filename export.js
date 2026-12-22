/* ===== ЕКСПОРТ З ПРОГРЕСОМ, ЧАСОМ І ПОМИЛКАМИ (підключати ОСТАННІМ) ===== */
document.head.append($('theme')); // щоб дизайн був поверх стилів з timeline.js

const box = document.createElement('dialog');
box.id = 'exportBox';
box.tabIndex = -1;
box.innerHTML = `<h3 id="exTitle"></h3>
<progress id="exBar" max="100" value="0"></progress>
<p id="exInfo"></p><p id="exTime"></p><pre id="exLog" hidden></pre>
<div class="row"><a class="btn main" id="exGet" hidden>⬇ Скачати відео</a><button class="btn" id="exClose"></button></div>`;
document.body.append(box);
box.addEventListener('cancel', e => e.preventDefault());
box.addEventListener('keydown', e => e.stopPropagation()); // гарячі клавіші не чіпають монтаж

let job = null, fileURL = '';
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function setProgress(percent, info) {
  job.percent = Math.max(job.percent, Math.min(100, percent));
  $('exBar').value = job.percent;
  $('exTitle').textContent = `Експорт: ${Math.floor(job.percent)}%`;
  document.title = `${Math.floor(job.percent)}% · SO2 Кліп-редактор`;
  if (info) $('exInfo').textContent = info;
}
function tick() {
  const passed = (performance.now() - job.start) / 1000;
  const done = job.percent - 8; // перші 8% це завантаження конвертера
  const left = done > 3 ? (performance.now() - job.encodeStart) / 1000 * (100 - job.percent) / done : 0;
  $('exTime').textContent = `Минуло ${clock(passed)}` + (left ? ` · залишилось приблизно ${clock(left)}` : '');
}

async function fetchBlob(url, type) {
  const res = await fetch(url, { signal: job.abort.signal }).catch(e => { throw new Error('NET ' + e.message); });
  if (!res.ok) throw new Error(`NET ${res.status} ${url}`);
  return URL.createObjectURL(new Blob([await res.arrayBuffer()], { type }));
}
const stopIfCancelled = () => { if (job.abort.signal.aborted) throw new Error('CANCEL'); };

exportMP4 = async function () {
  const { list, total } = sequence();
  if (!list.length) throw new Error('На стрічці немає відео. Натисніть «➕ Відео».');
  const overlays = S.overlays.map(o => ({ ...o })).filter(o => asset(o.assetId) && !asset(o.assetId).hidden);
  const music = S.assets.find(a => a.kind === 'audio' && !a.hidden);
  // перевіряємо тільки ті файли, які справді потрібні для відео
  const used = [...new Set([...list.map(i => i.a), ...overlays.map(o => asset(o.assetId)), ...(music ? [music] : []), ...list.map(i => pipInfo(i.c, i.a)?.b).filter(Boolean)])];
  const missing = used.filter(a => !a.file);
  if (missing.length) throw new Error('Після перезавантаження сторінки додайте ці файли ще раз (або видаліть їх зі списку):\n' + missing.map(a => '• ' + a.name).join('\n'));
  if (!window.WebAssembly) throw new Error('Цей браузер не підтримує експорт. Відкрийте сайт у Chrome.');
  if (location.protocol === 'file:') throw new Error('Відкрийте сайт через GitHub Pages (https://...), а не як файл з комп’ютера.');

  const [short, fps] = $('quality').value.split('-').map(Number), [W, H] = size(short);
  setProgress(1, 'Завантажую конвертер (близько 30 МБ)…');
  const { FFmpeg } = await import('https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/esm/index.js')
    .catch(e => { throw new Error('NET ' + e.message); });
  stopIfCancelled();
  const ff = job.ff = new FFmpeg();
  let log = '', base = 8, span = 0, length = 1;
  ff.on('log', ({ message }) => {
    log = (log + message + '\n').slice(-4000);
    const m = message.match(/time=(\d+):(\d+):([\d.]+)/);
    if (m && span) setProgress(base + span * Math.min(1, (m[1] * 3600 + m[2] * 60 + +m[3]) / length));
  });
  const worker = 'import "https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/esm/worker.js";';
  const core = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core';
  const coreURL = await fetchBlob(core + '.js', 'text/javascript');
  setProgress(3);
  const wasmURL = await fetchBlob(core + '.wasm', 'application/wasm');
  await ff.load({ classWorkerURL: URL.createObjectURL(new Blob([worker], { type: 'text/javascript' })), coreURL, wasmURL });
  const run = async args => {
    stopIfCancelled();
    log = '';
    if (await ff.exec(args)) throw new Error('FFMPEG\n' + log.slice(-600));
  };

  const path = {};
  for (const a of used) {
    const name = a.id + '.' + a.name.split('.').pop();
    await ff.createDir('/' + a.id);
    await ff.mount('WORKERFS', { blobs: [{ name, data: a.file }] }, '/' + a.id);
    path[a.id] = `/${a.id}/${name}`;
  }
  job.encodeStart = performance.now();
  let parts = '';
  for (const [n, { c, a, start, dur }] of list.entries()) {
    base = 8 + start / total * 84; span = dur / total * 84; length = dur;
    setProgress(base, `Шматок ${n + 1} з ${list.length}: ${a.name}`);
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
    const head = `[0:v]setpts=(PTS-STARTPTS)/${speed}`;
    const fg = `scale=${Math.round(W * z)}:${Math.round(H * z)}:force_original_aspect_ratio=decrease:force_divisible_by=2,` +
      `crop=w='min(iw,${W})':h='min(ih,${H})':x='(iw-ow)*${px}':y='(ih-oh)*${py}'`;
    let fc;
    if (needsBlur(c, a)) {
      const [bw, bh] = blurSize(W, H);
      fc = [`${head},split[b][f]`,
        `[b]scale=${bw}:${bh}:force_original_aspect_ratio=increase,crop=${bw}:${bh},scale=${W}:${H},setsar=1[bg]`,
        `[f]${fg},setsar=1[fg]`,
        `[bg][fg]overlay=x='(W-w)*${px}':y='(H-h)*${py}',fps=${fps}[v0]`];
    } else fc = [`${head},${fg},pad=${W}:${H}:x='(ow-iw)*${px}':y='(oh-ih)*${py}',setsar=1,fps=${fps}[v0]`];
    let k = 0;
    for (const o of overlays) {
      const from = Math.max(0, o.start - start), to = Math.min(dur, o.end - start);
      if (to <= from) continue;
      args.push('-i', path[o.assetId]);
      k++;
      fc.push(`[${k}:v]scale=${Math.round(W * o.size)}:-1,format=rgba,colorchannelmixer=aa=${o.opacity}[o${k}]`);
      fc.push(`[v${k - 1}][o${k}]overlay=x=(W-w)*${o.x}:y=(H-h)*${o.y}:enable='between(t,${from},${to})'[v${k}]`);
    }
    const pip = pipInfo(c, a);
    if (pip) {
      const [x, y, w, h] = pipRect(c, W, H, pip.b.el.videoWidth, pip.b.el.videoHeight);
      const delay = pip.delay / speed;
      args.push('-ss', `${pip.from}`, '-t', `${pip.to - pip.from}`, '-i', path[pip.b.id]);
      k++;
      fc.push(`[${k}:v]setpts=(PTS-STARTPTS)/${speed}+${delay}/TB,scale=${w}:${h},drawbox=w=iw:h=ih:color=white:t=3,setsar=1[o${k}]`);
      fc.push(`[v${k - 1}][o${k}]overlay=x=${x}:y=${y}:eof_action=pass:enable='gte(t,${delay})'[v${k}]`);
    }
    if (!audio) args.push('-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo');
    const tempo = speed < .5 ? `atempo=0.5,atempo=${speed * 2}` : `atempo=${speed}`;
    await run([...args, '-filter_complex', fc.join(';'),
      '-map', `[v${k}]`, '-map', audio ? '0:a:0' : `${k + 1}:a`,
      ...(audio ? ['-af', tempo + ',apad'] : []), '-t', `${dur}`,
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-ar', '44100', '-ac', '2', `p${n}.mp4`]);
    parts += `file 'p${n}.mp4'\n`;
  }
  span = 0;
  setProgress(93, 'Склеюю шматки…');
  await ff.writeFile('list.txt', parts);
  await run(['-f', 'concat', '-safe', '0', '-i', 'list.txt', '-c', 'copy', 'out.mp4']);
  let result = 'out.mp4';
  if (music) {
    setProgress(96, 'Додаю музику…');
    await run(['-i', 'out.mp4', '-stream_loop', '-1', '-i', path[music.id], '-filter_complex',
      '[1:a]volume=0.4[m];[0:a][m]amix=inputs=2:duration=first:normalize=0[a]',
      '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-t', `${total}`, 'music.mp4']);
    result = 'music.mp4';
  }
  return new Blob([await ff.readFile(result)], { type: 'video/mp4' });
};

function explain(e) {
  const text = String(e?.message || e);
  if (text.startsWith('NET')) return ['Не вдалося завантажити конвертер. Перевірте інтернет, вимкніть блокувальник реклами і спробуйте ще раз.', text];
  if (/memory|OOM|allocat|out of bounds|Aborted|could not be read/i.test(text)) return ['Не вистачило пам’яті. Виберіть 720p 30, закрийте інші вкладки або візьміть коротші відео.', text];
  if (text.startsWith('FFMPEG')) return ['Конвертер не зміг обробити відео. Нижче деталі, їх можна скинути мені.', text];
  return [text, ''];
}

$('export').onclick = async () => {
  playing = false;
  job = { percent: 0, start: performance.now(), encodeStart: performance.now(), abort: new AbortController() };
  const current = job;
  URL.revokeObjectURL(fileURL);
  $('exBar').hidden = false;
  $('exGet').hidden = $('exLog').hidden = true;
  $('exClose').textContent = 'Скасувати';
  $('exTime').textContent = '';
  setProgress(0, 'Перевіряю файли…');
  box.showModal();
  box.focus();
  const timer = setInterval(tick, 500);
  $('exClose').onclick = () => { current.abort.abort(); current.ff?.terminate(); };
  try {
    const blob = await exportMP4();
    stopIfCancelled();
    setProgress(100);
    saveStats(blob.size, (performance.now() - current.start) / 1000);
    fileURL = URL.createObjectURL(blob);
    Object.assign($('exGet'), { href: fileURL, download: `so2-clip-${Date.now()}.mp4`, hidden: false });
    $('exTitle').textContent = 'Відео готове ✅';
    $('exInfo').textContent = `${(blob.size / 1048576).toFixed(1)} МБ. Якщо не почало скачуватися саме, натисніть кнопку.`;
    $('exTime').textContent = `Зайняло ${clock((performance.now() - current.start) / 1000)}`;
    $('exGet').click();
  } catch (e) {
    console.error(e);
    const cancelled = current.abort.signal.aborted;
    const [message, details] = cancelled ? ['Експорт скасовано.', ''] : explain(e);
    $('exTitle').textContent = cancelled ? 'Скасовано' : 'Не вдалося скачати ❌';
    $('exInfo').textContent = message;
    $('exLog').textContent = details;
    $('exLog').hidden = !details;
    $('exBar').hidden = true;
  } finally {
    clearInterval(timer);
    current.ff?.terminate();
    job = null;
    document.title = 'SO2 Кліп-редактор';
    $('exClose').textContent = 'Закрити';
    $('exClose').onclick = () => box.close();
  }
};
addEventListener('beforeunload', e => { if (job) e.preventDefault(); });
