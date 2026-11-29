// Aviso de "Nueva versión disponible": las tablets dejan la página abierta todo el día y siguen con el JS viejo tras un despliegue.
// Compara el script principal (con hash) del index.html actual contra el que está cargado. Nunca recarga solo: avisa y deja el botón.
const CADA = 5 * 60 * 1000;
const SELECTOR = 'script[type=module][src*="/assets/"]';

/** Extrae el src del script principal de un texto HTML. @param {string} html */
export const scriptDe = html => (html.match(/<script[^>]*type=["']module["'][^>]*src=["']([^"']*\/assets\/[^"']*)["']/i)
  || html.match(/<script[^>]*src=["']([^"']*\/assets\/[^"']*)["'][^>]*type=["']module["']/i) || [])[1] || null;

/** Muestra la barra una sola vez. */
export function avisarNuevaVersion() {
  if (document.getElementById('aviso-version')) return;
  const b = document.createElement('div');
  b.id = 'aviso-version';
  b.className = 'aviso-version';
  b.setAttribute('role', 'status');
  const t = document.createElement('span');
  t.textContent = 'Hay una nueva versión disponible';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Recargar';
  btn.onclick = () => location.reload();
  b.append(t, btn);
  document.body.append(b);
}

/** Arranca la vigilancia de versión. Devuelve la función que la detiene. @param {number} [cada] */
export function vigilarVersion(cada = CADA) {
  const actual = document.querySelector(SELECTOR)?.getAttribute('src');
  if (!actual) return () => {};
  const revisar = async () => {
    try {
      const r = await fetch('/index.html', { cache: 'no-store' });
      const nuevo = scriptDe(await r.text());
      if (nuevo && nuevo !== actual) avisarNuevaVersion();
    } catch { /* sin red: se ignora */ }
  };
  const alVolver = () => { if (document.visibilityState === 'visible') revisar(); };
  const id = setInterval(revisar, cada);
  document.addEventListener('visibilitychange', alVolver);
  window.addEventListener('vite:preloadError', avisarNuevaVersion);
  return () => {
    clearInterval(id);
    document.removeEventListener('visibilitychange', alVolver);
    window.removeEventListener('vite:preloadError', avisarNuevaVersion);
  };
}
