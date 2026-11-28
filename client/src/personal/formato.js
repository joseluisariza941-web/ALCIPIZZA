// Formatos visibles iguales a la app original.

/** Pesos colombianos sin decimales: 28000 → "$28.000". @param {number} n */
export const pesos = n => '$' + Math.round(Number(n) || 0).toLocaleString('es-CO');

/** Fecha y hora corta como fd() original. @param {string|number|Date} t */
export const fechaHora = t => new Date(t).toLocaleString('es-CO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Fecha larga ("23 de noviembre de 2026"). Una fecha "AAAA-MM-DD" se lee a mediodía de Bogotá. @param {string|number|Date} t */
export const fechaLarga = t => {
  const d = typeof t === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t) ? new Date(t + 'T12:00:00-05:00') : new Date(t);
  return d.toLocaleDateString('es-CO', { dateStyle: 'long', timeZone: 'America/Bogota' });
};
