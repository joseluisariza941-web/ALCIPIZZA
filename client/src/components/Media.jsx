// Imagen, GIF o video de una promoción o combo (viene del mismo origen: /api/public/medios/...).

/** @param {{ url?:string|null, tipo?:string|null, alt?:string, className?:string }} p */
export default function Media({ url, tipo, alt = '', className = 'pim' }) {
  if (!url) return null;
  if (tipo === 'video') {
    return <video className={className} src={url} aria-label={alt} muted loop autoPlay playsInline preload="metadata" />;
  }
  return <img className={className} src={url} alt={alt} loading="lazy" />;
}
