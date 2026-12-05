// Lógica pura de Comidas (platos) y Extras.
import { isBebida } from './util.js';
import { unidadesCompatibles } from './unidades.js';

const porNombre = (insumos, n) => insumos.find(x => x.nombre.trim().toLowerCase() === String(n).trim().toLowerCase());

/** ¿La categoría es Pizzas? En ellas el precio, las porciones y el consumo los define el tamaño (🍕 Tamaños de pizza). */
export const esPizza = c => /^pizzas?$/i.test(String(c || '').trim());

/** Ids de los extras ofrecidos por un plato (acepta objetos Extra o ids). */
export const idsExtras = p => (p?.extras || []).map(e => (typeof e === 'object' ? e.id : e));

/** Texto de la píldora de un ingrediente (ipl original). */
export const pillIngrediente = g => {
  const u = g.unidad || g.unidadInsumo || 'und';
  return `${g.nombre} ${u === 'und' ? '×' + g.cantidad : g.cantidad + ' ' + u}`;
};

/**
 * @typedef {{ id?:number, nombre:string, precio:string, multiplicador:string }} VarForm
 * @typedef {{ insumo:string, cantidad:string, unidad:string }} IngForm
 * @typedef {{ nombre:string, emoji:string, categoria:string, imagenUrl:string, variantes:VarForm[],
 *   ingredientes:IngForm[], bebidaInsumo:string, extras:number[], salsas:string[], activo?:boolean }} PlatoForm
 */

/** @param {any|null} p plato de /api/admin/platos @returns {PlatoForm} */
export function platoAForm(p) {
  if (!p) return { nombre: '', emoji: '🍽️', categoria: '', imagenUrl: '', variantes: [{ nombre: '', precio: '', multiplicador: '1' }],
    ingredientes: [{ insumo: '', cantidad: '', unidad: 'g' }], bebidaInsumo: '', extras: [], salsas: [] };
  const b = isBebida(p.categoria), ing = p.ingredientes || [];
  return {
    nombre: p.nombre, emoji: p.emoji || '🍽️', categoria: p.categoria, imagenUrl: p.imagenUrl || '',
    variantes: (p.variantes || []).map(v => ({ id: v.id, nombre: v.nombre, precio: String(v.precio), multiplicador: String(v.multiplicador ?? 1) })),
    ingredientes: b ? [] : ing.map(g => ({ insumo: g.nombre, cantidad: String(g.cantidad), unidad: g.unidad || g.unidadInsumo || 'und' })),
    bebidaInsumo: b ? (ing[0]?.nombre || '') : '',
    extras: idsExtras(p), salsas: (p.salsas || []).map(nombreSalsa), activo: p.activo !== false,
  };
}

const conId = (id, o) => (id != null ? { id, ...o } : o);
/** La API entrega las salsas como {insumoId, nombre}; el formulario las maneja por nombre. */
const nombreSalsa = s => (typeof s === 'string' ? s : s.nombre);

/**
 * Valida el formulario del plato y arma el cuerpo para POST/PUT /api/admin/platos.
 * @param {PlatoForm} f @param {any[]} insumos
 * @returns {{error:string} | {body:any}}
 */
export function validarPlato(f, insumos) {
  const nombre = f.nombre.trim(), categoria = f.categoria.trim(), pizza = esPizza(categoria);
  if (isBebida(categoria)) return { error: 'Las bebidas se crean en la pestaña Bebidas' };
  // En pizzas el precio y el consumo salen del tamaño: el formulario no manda variantes.
  const variantes = pizza ? [] : f.variantes.map(v => conId(v.id, { nombre: String(v.nombre).trim(), precio: +v.precio, multiplicador: +v.multiplicador || 1 }))
    .filter(v => v.nombre && v.precio > 0);
  const ing = f.ingredientes.filter(g => g.insumo.trim() && +g.cantidad > 0);
  if (!nombre || !categoria || (!pizza && !variantes.length) || !ing.length)
    return { error: pizza ? 'Completa nombre, categoría y un ingrediente' : 'Completa nombre, categoría, al menos un tamaño con precio y un ingrediente' };
  const ingredientes = [];
  for (const g of ing) {
    const x = porNombre(insumos, g.insumo);
    if (!x) return { error: `El insumo "${g.insumo.trim()}" no existe: ingrésalo primero en Inventario` };
    // Inventario guarda NULL cuando el ingrediente usa la misma unidad del insumo.
    const unidad = g.unidad || x.unidad;
    if (!unidadesCompatibles(unidad, x.unidad)) return { error: `"${x.nombre}" se mide en ${x.unidad}: usa el mismo tipo de unidad` };
    ingredientes.push({ insumoId: x.id, cantidad: +g.cantidad, unidad });
  }
  const salsas = [];
  for (const n of pizza ? [] : f.salsas) {
    const x = porNombre(insumos, n);
    if (!x) return { error: `La salsa "${n}" no existe en Inventario` };
    salsas.push(x.id);
  }
  const base = { nombre, emoji: f.emoji || '🍽️', categoria, imagenUrl: f.imagenUrl || '' };
  const activo = f.activo !== undefined ? { activo: f.activo } : {};
  return { body: pizza ? { ...base, ingredientes, extras: f.extras, ...activo } : { ...base, variantes, ingredientes, salsas, extras: f.extras, ...activo } };
}

/** Cuerpo PUT de un plato existente cambiando solo los extras ofrecidos. */
export function platoABody(p, extras) {
  const base = { nombre: p.nombre, emoji: p.emoji, categoria: p.categoria, imagenUrl: p.imagenUrl || '' };
  const ingredientes = (p.ingredientes || []).map(g => ({ insumoId: g.insumoId, cantidad: g.cantidad, unidad: g.unidad || g.unidadInsumo || 'und' }));
  if (esPizza(p.categoria)) return { ...base, ingredientes, extras, ...(p.activo === false ? { activo: false } : {}) };
  return {
    ...base,
    variantes: p.variantes.map(v => conId(v.id, { nombre: v.nombre, precio: v.precio, multiplicador: v.multiplicador ?? 1, ...(v.insumoId != null ? { insumoId: v.insumoId } : {}) })),
    ingredientes,
    salsas: (p.salsas || []).map(s => (typeof s === 'object' ? s.insumoId : s)), extras,
    ...(p.tipoBebidaId != null ? { tipoBebidaId: p.tipoBebidaId } : {}),
  };
}

/**
 * Valida un extra (addX / xe originales) y arma el cuerpo de /api/admin/extras.
 * @param {{nombre:string, insumo:string, cantidad:string|number, unidad:string, precio:string|number, grupo:string}} f
 * @param {any[]} insumos
 */
export function validarExtra(f, insumos) {
  const nombre = String(f.nombre).trim(), cantidad = +f.cantidad, precio = +f.precio;
  if (!nombre || !(cantidad > 0) || !(precio >= 0) || f.precio === '') return { error: 'Completa nombre, cantidad y precio' };
  const x = porNombre(insumos, f.insumo);
  if (!x) return { error: 'Ese insumo no existe: ingrésalo primero en Inventario' };
  const unidad = f.unidad || x.unidad;
  if (!unidadesCompatibles(unidad, x.unidad)) return { error: `Usa el mismo tipo de unidad que el inventario (${x.unidad})` };
  return { body: { nombre, insumoId: x.id, cantidad, unidad, precio, grupo: String(f.grupo || '').trim() || null } };
}
