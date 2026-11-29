// Multimedia de promociones y combos: imagen, GIF o video (hasta 8 MB). Se guarda en la base como data URL.
import { leerImagen } from './imagen.js';

export const MAX_MEDIA = 8 * 1024 * 1024;
const TIPOS = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'];
const mb = n => (n / 1024 / 1024).toFixed(1).replace('.', ',');

/** Mensaje si el archivo no sirve (o ''). @param {{type:string,size:number}} file */
export function errorMedia(file) {
  if (!TIPOS.includes(file.type)) return 'Formato no permitido: usa imagen (JPG, PNG, WEBP), GIF o video (MP4, WEBM)';
  if (file.size > MAX_MEDIA) return `El archivo pesa ${mb(file.size)} MB y el máximo es 8 MB`;
  return '';
}

/** Bytes aproximados de un data URL. @param {string} url */
export const bytesDataUrl = url => Math.floor((String(url).length - String(url).indexOf(',') - 1) * 3 / 4);

/** Tipo de un data URL: 'video' | 'gif' | 'imagen'. @param {string} url */
export const tipoDataUrl = url => (/^data:video\//.test(url) ? 'video' : /^data:image\/gif/.test(url) ? 'gif' : 'imagen');

/**
 * Lee el archivo como data URL. Las imágenes se reducen; GIF y video van tal cual para no perder la animación.
 * @param {File} file @returns {Promise<string>}
 */
export async function leerMedia(file) {
  const e = errorMedia(file);
  if (e) throw new Error(e);
  const url = await leerImagen(file, 1280, 'image/jpeg', 0.82);
  if (bytesDataUrl(url) > MAX_MEDIA) throw new Error(`El archivo pesa ${mb(bytesDataUrl(url))} MB y el máximo es 8 MB`);
  return url;
}
