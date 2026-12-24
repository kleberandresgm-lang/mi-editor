// Editor de videos para niños. Todo ocurre en la tablet: no se sube nada.
const $ = (s) => document.querySelector(s);
const video = $('#video'), lienzo = $('#lienzo'), ctx = lienzo.getContext('2d');

const STICKERS = ['😂', '😱', '😎', '🔥', '💥', '👑', '⭐', '❤️', '👍', '💀', '🤡', '🚀', '💎', '🏆', '👀', '➡️'];
const TEXTOS = ['¡NOOO!', '¡ÉPICO!', 'GG', 'JAJAJA', '¿QUÉ?', '¡CUIDADO!', '¡GANÉ!', 'F', '¡DALE LIKE!'];
// Sonidos hechos aquí mismo (sin derechos de autor): [frecuencia inicial, final, inicio, duración, onda]
const SONIDOS = {
  'Boing': [[150, 600, 0, .35, 'sine']],
  'Ta-da': [[523, 523, 0, .15, 'square'], [784, 784, .16, .45, 'square']],
  'Falló': [[300, 280, 0, .3, 'sawtooth'], [250, 230, .32, .3, 'sawtooth'], [200, 90, .64, .6, 'sawtooth']],
  'Moneda': [[988, 988, 0, .08, 'square'], [1319, 1319, .08, .35, 'square']],
  'Láser': [[1400, 120, 0, .3, 'sawtooth']],
  'Golpe': [[120, 35, 0, .3, 'triangle']],
};

let inicio = 0, fin = 0, cosas = [], elegida = null;
let audio, salida, juego, grabacion = null, microfono = null, prueba = null, anterior = 0;

function prepararAudio() {
  if (!audio) {
    audio = new AudioContext();
    salida = audio.createGain();
    salida.connect(audio.destination);
    juego = audio.createGain(); // volumen del video, aparte para bajarlo cuando suena una voz
    juego.connect(salida);
    audio.createMediaElementSource(video).connect(juego);
  }
  audio.resume();
}

function sonar(nombre) {
  for (const [f1, f2, t, dur, onda] of SONIDOS[nombre]) {
    const o = audio.createOscillator(), g = audio.createGain(), t0 = audio.currentTime + t;
    o.type = onda;
    o.frequency.setValueAtTime(f1, t0);
    o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(.25, t0);
    g.gain.exponentialRampToValueAtTime(.001, t0 + dur);
    o.connect(g).connect(salida);
    o.start(t0);
    o.stop(t0 + dur);
  }
}

// ---------- voz ----------
function ponerVoz(c, val) {
  const muestras = emparejar(VOCES[val].efecto(c.original, audio.sampleRate));
  c.val = val;
  c.buffer = audio.createBuffer(1, muestras.length, audio.sampleRate);
  c.buffer.copyToChannel(muestras, 0);
  c.dur = c.buffer.duration;
}

function tocar(buffer, desde = 0) {
  const s = audio.createBufferSource();
  s.buffer = buffer;
  s.connect(salida);
  s.start(0, desde);
  return s;
}

function pararVoces() {
  prueba?.stop();
  prueba = null;
  callarVoces();
}

// Solo las que siguen al video; la de prueba sigue sonando.
function callarVoces() {
  for (const c of cosas) { c.suena?.stop(); c.suena = null; }
  juego?.gain.setTargetAtTime(1, audio.currentTime, .05);
}

function probarVoz(c) {
  pararVoces();
  prueba = tocar(c.buffer);
}

// Mantiene cada voz pegada a su momento del video, aunque se empiece por la mitad o el video se trabe.
function seguirVoces(t) {
  let hablando = false;
  for (const c of cosas) {
    if (c.tipo !== 'voz') continue;
    const toca = t >= c.t && t < c.t + c.dur;
    const corrida = c.suena && Math.abs(audio.currentTime - c.reloj - t) > .25;
    if (c.suena && (!toca || corrida)) { c.suena.stop(); c.suena = null; }
    if (toca && !c.suena) {
      c.suena = tocar(c.buffer, t - c.t);
      c.reloj = audio.currentTime - t;
    }
    hablando ||= toca;
  }
  juego.gain.setTargetAtTime(hablando ? .35 : 1, audio.currentTime, .05);
}

async function grabarVoz() {
  prepararAudio();
  video.pause();
  $('#avisoVoz').textContent = '';
  $('#editor').inert = true;
  let flujo;
  try {
    flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
  } catch {
    $('#editor').inert = false;
    $('#avisoVoz').textContent = 'No puedo usar el micrófono. Pídele ayuda a papá.';
    return;
  }
  if (video.currentTime >= fin - .5 || video.currentTime < inicio) {
    video.currentTime = inicio;
    await evento(video, 'seeked');
  }
  const grabador = new MediaRecorder(flujo), trozos = [];
  let desde = video.currentTime;
  grabador.ondataavailable = (e) => trozos.push(e.data);
  grabador.onstop = async () => {
    flujo.getTracks().forEach((t) => t.stop());
    video.pause();
    salida.gain.value = 1;
    microfono = null;
    $('#grabandoVoz').hidden = true;
    try {
      const b = await audio.decodeAudioData(await new Blob(trozos).arrayBuffer());
      const c = { tipo: 'voz', t: desde, original: b.getChannelData(0) };
      ponerVoz(c, 'Ardilla');
      cosas.push(c);
      elegida = c;
      refrescar();
      probarVoz(c);
    } catch {
      $('#avisoVoz').textContent = 'No se grabó nada. Prueba otra vez.';
    }
    $('#editor').inert = false;
  };
  microfono = { parar: () => grabador.state !== 'inactive' && grabador.stop() };
  salida.gain.value = 0; // sin sonido del juego, para que no se meta en el micrófono
  elegida = null;
  refrescar();
  $('#grabandoVoz').hidden = false;
  grabador.onstart = () => { desde = anterior = video.currentTime; video.play(); };
  grabador.start();
}

// ---------- cargar el video ----------
async function cargar(blob) {
  $('#error').textContent = '';
  if (video.src) URL.revokeObjectURL(video.src);
  video.src = URL.createObjectURL(blob);
  try {
    await evento(video, 'loadeddata');
    if (!isFinite(video.duration)) { // algunas grabaciones no dicen cuánto duran
      video.currentTime = 1e7;
      await evento(video, 'seeked');
      video.currentTime = 0;
      await evento(video, 'seeked');
    }
  } catch {
    $('#error').textContent = 'No pude abrir ese video. Prueba con otro.';
    return;
  }
  const escala = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
  lienzo.width = Math.round(video.videoWidth * escala / 2) * 2;
  lienzo.height = Math.round(video.videoHeight * escala / 2) * 2;
  pararVoces();
  inicio = 0; fin = video.duration; cosas = []; elegida = null;
  $('#tiempo').max = video.duration;
  $('#inicio').hidden = true;
  $('#editor').hidden = false;
  refrescar();
}

function evento(el, nombre) {
  return new Promise((ok, mal) => {
    el.addEventListener(nombre, ok, { once: true });
    el.addEventListener('error', mal, { once: true });
  });
}

// ---------- dibujar ----------
function visibles(t) { return cosas.filter((c) => t >= c.t && t < c.t + c.dur); }

function dibujar() {
  const t = video.currentTime, w = lienzo.width, h = lienzo.height;
  const activas = visibles(t);
  const zoom = activas.some((c) => c.tipo === 'zoom') ? 1.5 : 1;
  ctx.drawImage(video, (w - w * zoom) / 2, (h - h * zoom) / 2, w * zoom, h * zoom);
  if (activas.some((c) => c.tipo === 'byn')) {
    ctx.globalCompositeOperation = 'saturation';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const c of activas) {
    if (c.tipo !== 'sticker' && c.tipo !== 'texto') continue;
    const tam = c.tam * Math.min(w, h);
    ctx.font = `900 ${tam}px system-ui, sans-serif`;
    if (c.tipo === 'texto') {
      ctx.lineWidth = tam * .18;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#000';
      ctx.strokeText(c.val, c.x * w, c.y * h);
    }
    ctx.fillStyle = '#fff';
    ctx.fillText(c.val, c.x * w, c.y * h);
    c.ancho = ctx.measureText(c.val).width;
    if (c === elegida && !grabacion) {
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffe14d';
      ctx.strokeRect(c.x * w - c.ancho / 2 - 8, c.y * h - tam / 2 - 8, c.ancho + 16, tam + 16);
    }
  }
}

function ciclo() {
  if (!$('#editor').hidden && video.readyState >= 2) {
    const t = video.currentTime;
    if (!video.paused) {
      for (const c of cosas) if (c.tipo === 'sonido' && c.t >= anterior && c.t < t) sonar(c.val);
      seguirVoces(t);
    }
    // al llegar al final el navegador ya pone el video en pausa: se revisa aparte
    if ((!video.paused && t >= fin) || video.ended) {
      video.pause();
      grabacion?.parar();
      microfono?.parar();
    }
    anterior = t;
    dibujar();
    $('#tiempo').value = t;
    $('#reloj').textContent = reloj(t);
    $('#play').textContent = video.paused ? '▶' : '⏸';
    if (grabacion) $('#avance').value = (t - inicio) / (fin - inicio);
  }
  requestAnimationFrame(ciclo);
}

const reloj = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------- agregar y quitar cosas ----------
function agregar(tipo, val) {
  prepararAudio();
  video.pause();
  pararVoces();
  const c = { tipo, val, t: video.currentTime, dur: tipo === 'sonido' ? 0 : 3, x: .5, y: tipo === 'texto' ? .8 : .4, tam: tipo === 'texto' ? .12 : .2 };
  cosas.push(c);
  if (tipo === 'sonido') sonar(val);
  elegida = c;
  refrescar();
}

function nombre(c) {
  return { zoom: '🔍 Zoom', byn: '⚫ Blanco y negro', sonido: `🔊 ${c.val}`, voz: `${VOCES[c.val]?.icono} ${c.val}` }[c.tipo] || c.val;
}

function refrescar() {
  $('#seleccion').hidden = !elegida;
  document.querySelectorAll('[data-tam]').forEach((b) => (b.hidden = !elegida || !elegida.x || !['sticker', 'texto'].includes(elegida.tipo)));
  $('#voces').hidden = elegida?.tipo !== 'voz';
  document.querySelectorAll('#voces button').forEach((b) => b.classList.toggle('activa', b.dataset.voz === elegida?.val));
  $('#lista').replaceChildren(...[...cosas].sort((a, b) => a.t - b.t).map((c) => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.textContent = `${reloj(c.t)} ${nombre(c)}`;
    b.className = c === elegida ? 'elegido' : '';
    b.onclick = () => { video.pause(); video.currentTime = c.t + .01; elegida = c; refrescar(); };
    li.append(b);
    return li;
  }));
  $('#tramo').style.left = `${(inicio / video.duration) * 100}%`;
  $('#tramo').style.width = `${((fin - inicio) / video.duration) * 100}%`;
  const dura = fin - inicio;
  $('#largo').textContent = `Tu video dura ${reloj(dura)}` + (dura > 180 ? '. Es largo: córtalo a 3 minutos para que no se trabe.' : '');
}

function botones(panel, lista, tipo) {
  $(panel).append(...lista.map(([texto, val]) => {
    const b = document.createElement('button');
    b.textContent = texto;
    b.onclick = () => agregar(typeof tipo === 'function' ? tipo(val) : tipo, val);
    return b;
  }));
}
botones('#stickers', STICKERS.map((s) => [s, s]), 'sticker');
botones('#textos', TEXTOS.map((s) => [s, s]), 'texto');
botones('#sonidos', Object.keys(SONIDOS).map((s) => [s, s]), 'sonido');
botones('#efectos', [['🔍 Zoom', 'zoom'], ['⚫ Blanco y negro', 'byn']], (v) => v);
$('#voces').append(...Object.entries(VOCES).map(([val, { icono }]) => {
  const b = document.createElement('button');
  b.textContent = `${icono} ${val}`;
  b.dataset.voz = val;
  b.onclick = () => { video.pause(); ponerVoz(elegida, val); refrescar(); probarVoz(elegida); };
  return b;
}));

// ---------- controles ----------
$('#archivo').onchange = (e) => { if (e.target.files[0]) { prepararAudio(); cargar(e.target.files[0]); } e.target.value = ''; };
$('#play').onclick = () => {
  prepararAudio();
  if (!video.paused) return video.pause();
  pararVoces();
  if (video.currentTime >= fin - .1 || video.currentTime < inicio) video.currentTime = inicio;
  anterior = video.currentTime;
  elegida = null;
  refrescar();
  video.play();
};
$('#tiempo').oninput = (e) => { video.pause(); video.currentTime = +e.target.value; };
$('#desde').onclick = () => { inicio = Math.min(video.currentTime, video.duration - 1); if (fin <= inicio + 1) fin = video.duration; refrescar(); };
$('#hasta').onclick = () => { fin = Math.max(video.currentTime, 1); if (inicio >= fin - 1) inicio = 0; refrescar(); };
$('#grabarVoz').onclick = grabarVoz;
$('#pararVoz').onclick = () => microfono?.parar();
video.addEventListener('pause', callarVoces);
$('#quitar').onclick = () => { pararVoces(); cosas = cosas.filter((c) => c !== elegida); elegida = null; refrescar(); };
document.querySelectorAll('[data-tam]').forEach((b) => (b.onclick = () => {
  elegida.tam = Math.min(.6, Math.max(.06, elegida.tam * (b.dataset.tam > 0 ? 1.25 : .8)));
}));
document.querySelectorAll('#pestanas button').forEach((b) => (b.onclick = () => {
  document.querySelectorAll('#pestanas button').forEach((o) => o.classList.toggle('activa', o === b));
  document.querySelectorAll('.panel').forEach((p) => (p.hidden = p.id !== b.dataset.panel));
}));
$('#otro').onclick = () => {
  if (cosas.length && !confirm('¿Empezar con otro video? Se borra lo que pusiste.')) return;
  video.pause();
  pararVoces();
  $('#editor').hidden = true;
  $('#inicio').hidden = false;
};

// arrastrar stickers y textos
let arrastrando = false;
function punto(e) {
  const r = lienzo.getBoundingClientRect();
  return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
}
lienzo.onpointerdown = (e) => {
  const [x, y] = punto(e);
  const m = Math.min(lienzo.width, lienzo.height);
  elegida = visibles(video.currentTime).reverse().find((c) =>
    ['sticker', 'texto'].includes(c.tipo) &&
    Math.abs(x - c.x) * lienzo.width < c.ancho / 2 + 20 &&
    Math.abs(y - c.y) * lienzo.height < (c.tam * m) / 2 + 20) || null;
  arrastrando = !!elegida;
  if (arrastrando) { video.pause(); lienzo.setPointerCapture(e.pointerId); }
  refrescar();
};
lienzo.onpointermove = (e) => { if (arrastrando) [elegida.x, elegida.y] = punto(e).map((v) => Math.min(1, Math.max(0, v))); };
lienzo.onpointerup = lienzo.onpointercancel = () => (arrastrando = false);

// ---------- guardar ----------
const FORMATOS = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
let enlace = null;

$('#guardar').onclick = async () => {
  prepararAudio();
  video.pause();
  pararVoces();
  elegida = null;
  refrescar();
  $('#guardando').hidden = false;
  $('#estado').textContent = 'Guardando…';
  $('#nota').hidden = $('#avance').hidden = false;
  $('#descargar').hidden = true;
  $('#cerrar').textContent = 'Cancelar';
  $('#avance').value = 0;

  video.currentTime = inicio;
  await evento(video, 'seeked');
  dibujar();

  const destino = audio.createMediaStreamDestination();
  salida.connect(destino);
  const flujo = new MediaStream([...lienzo.captureStream(30).getVideoTracks(), ...destino.stream.getAudioTracks()]);
  const tipo = FORMATOS.find((f) => MediaRecorder.isTypeSupported(f));
  const grabador = new MediaRecorder(flujo, { mimeType: tipo, videoBitsPerSecond: 6_000_000 });
  const trozos = [];
  let cancelado = false, pantalla;
  navigator.wakeLock?.request('screen').then((w) => (pantalla = w)).catch(() => {});
  grabador.ondataavailable = (e) => trozos.push(e.data);
  grabador.onstop = () => {
    salida.disconnect(destino);
    flujo.getTracks().forEach((t) => t.stop());
    pantalla?.release();
    grabacion = null;
    if (cancelado) return;
    const blob = new Blob(trozos, { type: tipo.split(';')[0] });
    if (enlace) URL.revokeObjectURL(enlace);
    enlace = URL.createObjectURL(blob);
    const a = $('#descargar');
    a.href = enlace;
    a.download = `mi-video-${Date.now()}.${tipo.includes('mp4') ? 'mp4' : 'webm'}`;
    a.hidden = false;
    $('#estado').textContent = '¡Listo! 🎉';
    $('#nota').hidden = $('#avance').hidden = true;
    $('#cerrar').textContent = 'Seguir editando';
  };
  grabacion = {
    parar: () => grabador.state !== 'inactive' && grabador.stop(),
    cancelar() { cancelado = true; video.pause(); this.parar(); },
  };
  grabador.start(1000);
  anterior = inicio;
  video.play();
};

$('#cerrar').onclick = () => { grabacion?.cancelar(); $('#guardando').hidden = true; };
document.addEventListener('visibilitychange', () => {
  if (document.hidden) microfono?.parar();
  if (document.hidden && grabacion) {
    grabacion.cancelar();
    $('#estado').textContent = 'Se detuvo porque saliste de la app. Vuelve a guardar.';
    $('#nota').hidden = $('#avance').hidden = true;
    $('#cerrar').textContent = 'Volver';
  }
});

requestAnimationFrame(ciclo);
navigator.serviceWorker?.register('sw.js');
