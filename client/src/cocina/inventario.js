// Lógica pura de Inventario y compras.
import { fd } from './util.js';
import { unidadesCompatibles } from './unidades.js';

const buscar = (lista, nombre) => lista.find(x => x.nombre.trim().toLowerCase() === nombre.trim().toLowerCase());

/**
 * Valida el formulario "Ingresar producto" y arma el cuerpo de POST /api/compras.
 * Con tipo "bebida" pide tipo de bebida y tamaño (si el producto es nuevo) y la unidad es siempre "und".
 * @param {{nombre:string, tipo:string, cantidad:string, unidad:string, costo:string, surtidor:string, tipoBebidaId?:string, tamano?:string}} f
 * @param {any[]} insumos
 * @returns {{error:string} | {body:any, nuevo:boolean}}
 */
export function validarCompra(f, insumos) {
  const nombre = f.nombre.trim(), cantidad = +f.cantidad, costo = +f.costo || 0;
  const beb = f.tipo === 'bebida';
  if (!nombre) return { error: 'Escribe el producto' };
  if (!(cantidad > 0)) return { error: beb ? 'Escribe la cantidad (und)' : 'Escribe la cantidad' };
  if (beb && !Number.isInteger(cantidad)) return { error: 'Las bebidas se cuentan en unidades enteras' };
  const surtidorId = !f.surtidor || f.surtidor === 'tienda' ? null : +f.surtidor;
  const x = buscar(insumos, nombre);
  const unidad = beb ? 'und' : f.unidad;
  if (x && !unidadesCompatibles(unidad, x.unidad)) return { error: 'Unidad incompatible: este producto se mide en ' + x.unidad };
  const base = { cantidad, unidad, costo, surtidorId };
  if (x) return { body: { insumoId: x.id, ...base }, nuevo: false };
  if (!beb) return { body: { nuevoInsumo: { nombre, tipo: f.tipo, unidad }, ...base }, nuevo: true };
  const tamano = String(f.tamano || '').trim();
  if (!f.tipoBebidaId) return { error: 'Elige el tipo de bebida' };
  if (!tamano) return { error: 'Escribe el tamaño (ej: 237 ml)' };
  return { body: { nuevoInsumo: { nombre, tipo: 'bebida', tipoBebidaId: +f.tipoBebidaId, tamano }, ...base }, nuevo: true };
}

/** Categorías del inventario (tipo del insumo) y su título. */
export const CATEGORIAS = [['insumo', 'Insumos'], ['salsa', 'Salsas'], ['bebida', 'Bebidas']];

/** Productos de una categoría; "todas" no filtra. */
export const deCategoria = (lista, cat) => (cat === 'todas' ? lista : lista.filter(x => (x.tipo || 'insumo') === cat));

/** Nombre del tipo de una bebida (usa tipoBebida del insumo o lo busca en la lista de tipos). */
export const nombreTipo = (x, tipos = []) => x.tipoBebida || tipos.find(t => t.id === x.tipoBebidaId)?.nombre || '—';

/** Mueve el tipo `id` una posición (−1 arriba, +1 abajo) y devuelve los ids en el orden nuevo, o null si no se puede. */
export function reordenar(tipos, id, delta) {
  const ids = tipos.map(t => t.id), i = ids.indexOf(id), j = i + delta;
  if (i < 0 || j < 0 || j >= ids.length) return null;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  return ids;
}

const t = c => new Date(c.fecha).getTime();
/** Compra más reciente de un insumo. */
export const ultimaCompra = (compras, insumoId) =>
  compras.filter(c => c.insumo?.id === insumoId).sort((a, b) => t(b) - t(a))[0];

/** Nombre del surtidor de un insumo (sn original). */
export const nombreSurtidor = (id, surtidores) =>
  id == null ? 'Compra en tienda' : (surtidores.find(z => z.id === id)?.nombre || 'Surtidor eliminado');

const surtidorCompra = c => (c.surtidor ? c.surtidor.nombre : 'Compra en tienda');
/** Historial filtrado por texto, más recientes primero (hc original). */
export const filtrarCompras = (compras, q) => compras.slice().sort((a, b) => t(b) - t(a))
  .filter(c => `${c.insumo?.nombre} ${fd(c.fecha)} ${c.registradoPor?.nombre || ''} ${surtidorCompra(c)}`.toLowerCase().includes(q.toLowerCase()));

export { surtidorCompra };
export const totalInvertido = compras => compras.reduce((a, c) => a + (Number(c.costo) || 0), 0);
