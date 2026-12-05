// Lógica pura de las pizzas combinadas (tipos, tamaños y preparaciones) y de los componentes de combo.

/**
 * @typedef {{ id:number, nombre:string, sabores:number, orden?:number }} Preparacion
 * @typedef {{ platoId:number, nombre:string, ingredientes:string[] }} TipoPizza
 * @typedef {{ id:number, nombre:string, precio:number, porciones:number }} TamanoPizza
 * @typedef {{ tamanos:TamanoPizza[], preparaciones:Preparacion[], tipos:TipoPizza[] }} DatosPizza
 */

/** Datos vacíos mientras llegan de GET /api/public/pizzas. @type {DatosPizza} */
export const PIZZAS_VACIAS = { tamanos: [], preparaciones: [], tipos: [] };

/** "1 Completa": la preparación de un solo sabor (la primera). @param {Preparacion[]} [preps] */
export const preparacionPorDefecto = preps => (preps || []).find(x => x.sabores === 1) || preps?.[0] || null;

/**
 * Unión sin repetir de los ingredientes de los tipos elegidos, en orden: los del primero y luego los nuevos de cada siguiente.
 * @param {TipoPizza[]} tipos @param {number[]} ids @param {string[]} [alternos] ingredientes del plato si el tipo no viene en `tipos`
 */
export function ingredientesUnion(tipos, ids, alternos = []) {
  const out = [];
  ids.forEach((id, i) => {
    const lista = (tipos || []).find(t => t.platoId === id)?.ingredientes ?? (i === 0 ? alternos : []);
    for (const k of lista) if (!out.includes(k)) out.push(k);
  });
  return out;
}

/** Parte del cuerpo de la API de una pizza combinada. @param {{preparacionId?:number, sabores?:{platoId:number}[]}} c */
export const partePizzaApi = c => (c.preparacionId && c.sabores?.length > 1
  ? { preparacionId: c.preparacionId, sabores: c.sabores.map(s => s.platoId) } : {});

/** Parte del cuerpo de la API de un combo: la personalización de cada plato. @param {{componentes?:any[]}} c */
export const parteComboApi = c => {
  const hay = (c.componentes || []).filter(x => x.platoId != null && x.varianteId != null);
  return hay.length ? {
    componentes: hay.map(x => ({
      platoId: x.platoId, varianteId: x.varianteId, sin: [...(x.sin || [])], salsas: [...(x.salsas || [])],
      ...((x.nota || '').trim() ? { nota: x.nota.trim() } : {}),
    })),
  } : {};
};

/**
 * Al editar un pedido solo llega el nombre de la preparación: le pone su id (devuelve la misma lista si no hay cambios).
 * @template {{preparacion?:string|null, preparacionId?:number}} T @param {T[]} items @param {Preparacion[]} preps
 */
export function completarPreparaciones(items, preps) {
  if (!preps?.length || !items.some(i => i.preparacion && !i.preparacionId)) return items;
  return items.map(i => {
    const p = i.preparacion && !i.preparacionId ? preps.find(x => x.nombre === i.preparacion) : null;
    return p ? { ...i, preparacionId: p.id } : i;
  });
}
