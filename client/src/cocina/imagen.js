// Lee una imagen elegida por el usuario como data URL, reducida como en upImg/upLogo/upBg originales.
// JPEG/PNG/WEBP se recomprimen con canvas; GIF (y otros formatos animados) se guardan tal cual
// para no perder la animación.

const RECOMPRIMIBLES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const CRUDOS = new Set(['image/gif', 'video/mp4', 'video/webm']);

/** Máximo de un GIF o video del plato (la API acepta hasta 8 MB). */
export const MAX_MEDIO_BYTES = 8 * 1024 * 1024;
/** Máximo de un GIF sin recomprimir en logo, fondo o QR (la API acepta 3.000.000 de caracteres). */
const MAX_CRUDO_BYTES = 2_000_000;


/** @param {File} file @param {number} max */
function revisarPeso(file, max) {
  if (file.size > max) throw new Error(`El archivo pesa ${(Math.ceil(file.size / 1048576 * 10) / 10).toString().replace(".", ",")} MB y el máximo es ${Math.round(max / 1048576 * 10) / 10} MB. Elige uno más liviano.`);
}

/** @param {File} file @returns {Promise<string>} data URL sin tocar */
function leerCrudo(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onerror = () => rej(new Error('No se pudo leer ese archivo'));
    r.onload = () => res(String(r.result));
    r.readAsDataURL(file);
  });
}

/**
 * @param {File} file
 * @param {number} max lado mayor en píxeles
 * @param {string} [tipo] formato de salida
 * @param {number} [calidad]
 * @returns {Promise<string>} data URL
 */
export function leerImagen(file, max, tipo = 'image/jpeg', calidad = 0.8) {
  if (!RECOMPRIMIBLES.has(file.type)) return leerCrudo(file);
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onerror = () => rej(new Error('No se pudo leer esa imagen'));
    r.onload = () => {
      const src = String(r.result);
      const c = document.createElement('canvas');
      let ctx = null;
      try { ctx = c.getContext('2d'); } catch { /* sin canvas */ }
      if (!ctx) return res(src); // sin canvas: se guarda tal cual
      const im = new Image();
      im.onload = () => {
        const k = Math.min(1, max / Math.max(im.width, im.height));
        c.width = Math.max(1, im.width * k); c.height = Math.max(1, im.height * k);
        ctx.drawImage(im, 0, 0, c.width, c.height);
        res(c.toDataURL(tipo, calidad));
      };
      im.onerror = () => rej(new Error('No se pudo leer esa imagen'));
      im.src = src;
    };
    r.readAsDataURL(file);
  });
}

/**
 * Foto, GIF o video corto (mp4/webm) de un plato o bebida como data URL.
 * Las fotos se reducen; los GIF y videos se guardan tal cual y pueden pesar hasta 8 MB.
 * @param {File} file @returns {Promise<string>}
 */
export function leerMedio(file) {
  if (RECOMPRIMIBLES.has(file.type)) return leerImagen(file, 900, 'image/jpeg', 0.8);
  if (!CRUDOS.has(file.type)) return Promise.reject(new Error('Formato no admitido: usa PNG, JPG, WEBP, GIF, MP4 o WebM'));
  try { revisarPeso(file, MAX_MEDIO_BYTES); } catch (e) { return Promise.reject(e); }
  return leerCrudo(file);
}
