/** ¿La dirección es un video (data URL video/mp4 o video/webm, o un archivo .mp4/.webm)? */
export const esVideo = src => /^data:video\/(mp4|webm)/.test(src || '') || /\.(mp4|webm)(\?.*)?$/i.test(src || '');

/**
 * Foto, GIF o video corto (platos, promociones y combos): se dibuja con <img> o, si es video, con <video>
 * en bucle y sin sonido. `tipo` ('video'|'imagen') es opcional: sin él se deduce de la dirección.
 * Recibe los mismos atributos que <img> (className, style, alt, src).
 */
export default function Medio({ src, tipo, alt = '', ...resto }) {
  if (!src) return null;
  if (tipo === 'video' || esVideo(src)) {
    return <video src={src} aria-label={alt || undefined} autoPlay muted loop playsInline preload="metadata" {...resto} />;
  }
  return <img src={src} alt={alt} loading="lazy" {...resto} />;
}
