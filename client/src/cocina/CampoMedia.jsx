// Selector de imagen, GIF o video para una promoción o un combo.
// valor: undefined = sin cambios · string = archivo nuevo (data URL) · null = quitar.
import Media from '../components/Media.jsx';
import { leerMedia, tipoDataUrl } from './media.js';
import { toastError } from './toast.js';

/** @param {{ valor: string|null|undefined, actual?: {url:string|null,tipo:string|null}, onCambio: (v:string|null|undefined)=>void }} p */
export default function CampoMedia({ valor, actual, onCambio }) {
  const url = valor === undefined ? actual?.url : valor;
  const tipo = valor === undefined ? actual?.tipo : valor ? tipoDataUrl(valor) : null;

  async function elegir(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try { onCambio(await leerMedia(file)); } catch (err) { toastError(err); }
  }

  return (
    <div style={{ margin: '.6rem 0' }}>
      <label>Imagen, GIF o video (máx. 8 MB)
        <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" onChange={elegir} />
      </label>
      {url && (
        <div style={{ marginTop: '.4rem' }}>
          <Media url={url} tipo={tipo} alt="Vista previa" className="fmedia" />
          <div><button type="button" className="btn s y" onClick={() => onCambio(null)}>Quitar archivo</button></div>
        </div>
      )}
    </div>
  );
}
