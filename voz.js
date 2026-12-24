// Efectos de voz. Reciben y devuelven muestras de audio (Float32Array); hz = muestras por segundo.
const VOCES = {
  'Ardilla': { icono: '🐿️', efecto: (x, hz) => cambiarTono(x, 1.7, hz) },
  'Monstruo': { icono: '👹', efecto: (x, hz) => cambiarTono(x, .62, hz) },
  'Robot': { icono: '🤖', efecto: robot },
  'Eco': { icono: '🏔️', efecto: eco },
};

// Hace la voz más aguda (factor > 1) o más grave (factor < 1) sin cambiar cuánto dura,
// para que siga cuadrando con el video: primero la estira y luego la lee más rápido o más lento.
function cambiarTono(x, factor, hz) {
  const estirada = estirar(x, factor, hz);
  const y = new Float32Array(x.length);
  for (let i = 0; i < y.length; i++) {
    const p = i * factor, a = Math.floor(p);
    y[i] = (estirada[a] || 0) + ((estirada[a + 1] || 0) - (estirada[a] || 0)) * (p - a);
  }
  return y;
}

// Pega pedacitos de 40 ms encimados. Cada uno se busca donde mejor continúa al anterior, para que no suene cortado.
function estirar(x, factor, hz) {
  const medio = Math.round(hz * .02), margen = Math.round(hz * .008);
  const y = new Float32Array(Math.ceil(x.length * factor) + 2 * medio);
  let previo = 0;
  for (let k = 0; k * medio < x.length * factor; k++) {
    const ideal = Math.round((k * medio) / factor), sigue = previo + medio;
    let mejor = ideal, puntos = -Infinity;
    for (let c = Math.max(0, ideal - margen); k && c <= ideal + margen; c += 8) {
      let parecido = 0, energia = 1e-6;
      for (let i = 0; i < medio; i += 16) {
        const v = x[c + i] || 0;
        parecido += v * (x[sigue + i] || 0);
        energia += v * v;
      }
      parecido /= Math.sqrt(energia);
      if (parecido > puntos) { puntos = parecido; mejor = c; }
    }
    for (let i = 0; i < 2 * medio; i++) {
      y[k * medio + i] += (x[mejor + i] || 0) * (.5 - .5 * Math.cos((Math.PI * i) / medio));
    }
    previo = mejor;
  }
  return y;
}

function robot(x, hz) {
  const y = new Float32Array(x.length), d = Math.round(hz * .009);
  for (let i = 0; i < y.length; i++) {
    y[i] = x[i] * Math.sin((2 * Math.PI * 70 * i) / hz) + (i >= d ? y[i - d] * .6 : 0);
  }
  return y;
}

function eco(x, hz) {
  const d = Math.round(hz * .28), y = new Float32Array(x.length + d * 4);
  for (let i = 0; i < y.length; i++) y[i] = (x[i] || 0) + (i >= d ? y[i - d] * .45 : 0);
  return y;
}

// Sube el volumen de las voces bajitas y evita que las fuertes revienten.
function emparejar(x) {
  let pico = 0;
  for (const v of x) pico = Math.max(pico, Math.abs(v));
  const g = Math.min(8, .9 / (pico || 1));
  return x.map((v) => v * g);
}
