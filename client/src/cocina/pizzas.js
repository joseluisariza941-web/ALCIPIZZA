// Lógica pura de los tamaños y las combinaciones (preparaciones) de pizza.

/** @param {any|null} t TamanoPizza de GET /api/pizza-tamanos @returns {any} formulario (todo como texto, salvo activo) */
export const tamanoAForm = t => ({
  nombre: t?.nombre ?? '', precio: String(t?.precio ?? ''), porciones: String(t?.porciones ?? ''),
  multiplicador: String(t?.multiplicador ?? '1'), orden: String(t?.orden ?? '0'), activo: t?.activo ?? true,
});

/** @param {any|null} p PreparacionPizza @returns {any} */
export const preparacionAForm = p => ({
  nombre: p?.nombre ?? '', sabores: String(p?.sabores ?? '1'), orden: String(p?.orden ?? '0'), activo: p?.activo ?? true,
});

const entero = (v, min, max) => v !== '' && Number.isInteger(+v) && +v >= min && +v <= max;

/** Valida un tamaño y arma el cuerpo de POST/PUT /api/pizza-tamanos. @returns {{error:string}|{body:any}} */
export function validarTamano(f) {
  const nombre = String(f.nombre).trim();
  if (!nombre) return { error: 'Escribe el nombre del tamaño' };
  if (!entero(f.precio, 0, Infinity)) return { error: 'El precio debe ser un número entero, desde 0' };
  if (!entero(f.porciones, 1, 100)) return { error: 'Las porciones van de 1 a 100' };
  if (!(+f.multiplicador > 0)) return { error: 'El consumo debe ser mayor que 0 (1 = normal, 0.5 = mitad)' };
  if (!entero(f.orden === '' ? '0' : f.orden, 0, Infinity)) return { error: 'El orden debe ser un número entero' };
  return { body: { nombre, precio: +f.precio, multiplicador: +f.multiplicador, porciones: +f.porciones, orden: +(f.orden || 0), activo: !!f.activo } };
}

/** Valida una combinación y arma el cuerpo de POST/PUT /api/pizza-preparaciones. @returns {{error:string}|{body:any}} */
export function validarPreparacion(f) {
  const nombre = String(f.nombre).trim();
  if (!nombre) return { error: 'Escribe el nombre de la combinación' };
  if (!entero(f.sabores, 1, 4)) return { error: 'Los sabores van de 1 a 4' };
  if (!entero(f.orden === '' ? '0' : f.orden, 0, Infinity)) return { error: 'El orden debe ser un número entero' };
  return { body: { nombre, sabores: +f.sabores, orden: +(f.orden || 0), activo: !!f.activo } };
}
