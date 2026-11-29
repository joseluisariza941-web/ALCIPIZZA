// Lógica pura de los combos (formulario, validación y cuerpo para la API).
export const lineaVacia = () => ({ platoId: '', varianteId: '', cantidad: 1 });

/** Formulario vacío de un combo. */
export const comboVacio = () => ({ nombre: '', descripcion: '', precio: '', platos: [lineaVacia()], fechaLimite: '', activo: true });

/** Combo de la API a formulario. @param {any} c */
export const aFormCombo = c => ({
  nombre: c.nombre, descripcion: c.descripcion || '', precio: String(c.precio ?? ''), fechaLimite: c.fechaLimite || '', activo: c.activo !== false,
  platos: (c.componentes || []).map(x => ({ platoId: x.platoId, varianteId: x.varianteId, cantidad: x.cantidad })),
});

/** Mensaje de lo que falta o está mal (o ''). @param {any} f */
export function errorCombo(f) {
  if (!f.nombre.trim()) return 'Escribe el nombre';
  if (!(Number(f.precio) > 0)) return 'El precio debe ser mayor que 0';
  const lineas = f.platos.filter(l => l.platoId !== '' || l.varianteId !== '');
  if (!lineas.length) return 'Agrega al menos un plato al combo';
  if (lineas.some(l => !l.platoId || !l.varianteId)) return 'Elige el plato y el tamaño de cada línea';
  if (lineas.some(l => !(Number(l.cantidad) >= 1 && Number(l.cantidad) <= 20))) return 'La cantidad de cada plato va de 1 a 20';
  return '';
}

/** Formulario a cuerpo de la API. `media` solo viaja si cambió (string) o se quitó (null). @param {any} f */
export function comboBody(f) {
  const b = /** @type {any} */ ({
    nombre: f.nombre.trim(), descripcion: f.descripcion.trim() || null, precio: Number(f.precio), activo: !!f.activo,
    fechaLimite: f.fechaLimite || null,
    platos: f.platos.filter(l => l.platoId && l.varianteId).map(l => ({ platoId: Number(l.platoId), varianteId: Number(l.varianteId), cantidad: Number(l.cantidad) })),
  });
  if (f.media !== undefined) b.media = f.media;
  return b;
}

/** Cuánto costaría pedir lo mismo por separado (para mostrar el ahorro). @param {any} f @param {any[]} platos */
export function precioNormal(f, platos) {
  return f.platos.reduce((a, l) => {
    const v = platos.find(p => p.id === Number(l.platoId))?.variantes.find(x => x.id === Number(l.varianteId));
    return a + (v ? v.precio * (Number(l.cantidad) || 0) : 0);
  }, 0);
}
