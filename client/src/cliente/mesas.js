// Color de cada mesa: el que fijó cocina o uno de la paleta según el número.

export const PALETA_MESAS = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#00acc1', '#1e88e5', '#8e24aa', '#6d4c41'];

const HEX = /^#[0-9a-f]{6}$/i;

/** Color de la mesa n. @param {number|string} n @param {Record<string,string>|null} [colores] */
export function colorMesa(n, colores) {
  const k = Number(n);
  const c = colores && !Array.isArray(colores) ? colores[String(k)] : '';
  if (typeof c === 'string' && HEX.test(c)) return c.toLowerCase();
  const i = ((k || 1) - 1) % PALETA_MESAS.length;
  return PALETA_MESAS[i < 0 ? i + PALETA_MESAS.length : i];
}

/** Número de mesa de un destino ("Mesa 3", "En el local · Mesa 3") o del campo mesa; null si no es mesa. @param {string|undefined|null} destino @param {number|string|null} [mesa] */
export function mesaDe(destino, mesa) {
  const m = /mesa\s+(\d+)/i.exec(destino || '');
  const n = m ? Number(m[1]) : Number(mesa);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Colores a guardar: solo las mesas que existen y con un #rrggbb válido.
 * @param {Record<string,string>} colores @param {number} mesas
 */
export function coloresBody(colores, mesas) {
  /** @type {Record<string,string>} */
  const r = {};
  for (let i = 1; i <= mesas; i++) {
    const c = colores?.[String(i)];
    if (c && HEX.test(c)) r[String(i)] = c.toLowerCase();
  }
  return r;
}
