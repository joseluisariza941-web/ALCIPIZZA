// Redes sociales, ubicación y reseña del local: valores por defecto y lectura segura desde la configuración pública.

export const REDES_INICIALES = {
  facebook: 'https://www.facebook.com/alcipi',
  instagram: 'https://www.instagram.com/alci.pizza/',
  ubicacionTexto: 'Calle 4, Güepsa, Santander',
  ubicacionUrl: 'https://maps.app.goo.gl/RMeGi2dnmzTygJXh7',
  resenaUrl: 'https://search.google.com/local/writereview?placeid=ChIJYwNZh537QY4RdLwPcOnLwBU',
};

/** Solo https: nunca javascript: u otros esquemas. @param {any} u */
export const urlSegura = u => typeof u === 'string' && /^https:\/\/[^\s<>"']+$/i.test(u.trim());

/**
 * Redes de la configuración con los valores iniciales de lo que falte. Un campo vaciado a propósito se respeta.
 * @param {{redes?: Partial<typeof REDES_INICIALES>}|null|undefined} config
 * @returns {typeof REDES_INICIALES}
 */
export function redesDe(config) {
  const r = config?.redes && typeof config.redes === 'object' && !Array.isArray(config.redes) ? config.redes : {};
  return { ...REDES_INICIALES, ...r };
}
