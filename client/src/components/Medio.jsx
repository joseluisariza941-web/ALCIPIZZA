/** ¿La dirección es un video (data URL video/mp4 o video/webm, o un archivo .mp4/.webm)? */
export const esVideo = src => /^data:video\/(mp4|webm)/.test(src || '') || /\.(mp4|webm)(\?.*)?$/i.test(src || '');

/**
 * Foto, GIF o video corto de un plato: se dibuja con <img> o, si es video, con <video> en bucle y sin sonido.
 * Recibe los mismos atributos que <img> (className, style, alt, src).
 */
export default function Medio({ src, alt = '', ...resto }) {
  if (esVideo(src)) {
    return <video src={src} aria-label={alt || undefined} autoPlay muted loop playsInline {...resto} />;
  }
  return <img src={src} alt={alt} {...resto} />;
}
