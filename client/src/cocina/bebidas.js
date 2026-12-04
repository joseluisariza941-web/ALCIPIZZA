// Lógica pura de las fichas de bebida (Comidas → Bebidas): una ficha por tipo, un tamaño por producto del inventario.
import { isBebida } from './util.js';
import { idsExtras } from './platos.js';

/** Fichas de bebida (categoría Bebidas) y platos que no lo son. */
export const esFichaBebida = p => isBebida(p.categoria);
export const soloPlatos = lista => lista.filter(p => !esFichaBebida(p));
export const soloBebidas = lista => lista.filter(esFichaBebida);

/**
 * Filas propuestas al elegir un tipo: los productos del inventario que aún no están a la venta.
 * @param {any[]} productos respuesta de GET /api/tipos-bebida/:id/productos
 */
export const filasPropuestas = productos => productos.filter(x => !x.enVenta)
  .map(x => ({ insumoId: x.insumoId, producto: x.nombre, nombre: x.tamano || '', precio: '' }));

/**
 * Filas de una ficha existente: sus tamaños actuales (con el nombre del producto ligado).
 * @param {any} plato @param {any[]} productos
 */
export const filasDeFicha = (plato, productos) => (plato?.variantes ?? []).map(v => ({
  id: v.id, insumoId: v.insumoId ?? null,
  producto: productos.find(x => x.insumoId === v.insumoId)?.nombre ?? v.nombre,
  nombre: v.nombre, precio: String(v.precio ?? ''),
}));

/** Productos que se pueden agregar como tamaño: los libres o los que ya son de esta ficha, y que no estén ya en las filas. */
export const productosLibres = (productos, filas, plato) => productos.filter(x =>
  (!x.enVenta || x.enVenta.platoId === plato?.id) && !filas.some(f => f.insumoId === x.insumoId));

/**
 * Valida la ficha y arma el cuerpo de POST/PUT /api/admin/platos.
 * @param {{ tipo: any, filas: any[], plato: any|null }} p
 * @returns {{error:string} | {body:any}}
 */
export function validarFicha({ tipo, filas, plato }) {
  if (!tipo) return { error: 'Elige el tipo de bebida' };
  if (!filas.length) return { error: 'Agrega al menos un tamaño' };
  const variantes = [];
  for (const f of filas) {
    const nombre = String(f.nombre).trim(), precio = +f.precio;
    if (!nombre) return { error: `Escribe el tamaño de ${f.producto}` };
    if (!(precio > 0)) return { error: `Escribe el precio de venta de ${f.producto}` };
    variantes.push({ ...(f.id != null ? { id: f.id } : {}), nombre, precio, multiplicador: 1, insumoId: f.insumoId });
  }
  return { body: {
    nombre: tipo.nombre, emoji: plato?.emoji || '🥤', categoria: 'Bebidas', activo: plato?.activo ?? true,
    tipoBebidaId: tipo.id, variantes, ingredientes: [], salsas: [], extras: idsExtras(plato),
  } };
}
