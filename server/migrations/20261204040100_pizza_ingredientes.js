// Ingredientes de los 7 tipos de pizza de la carta. Solo se siembran en el tipo que NO tiene ingredientes cargados
// (lo que la cocina ya escribió no se toca). Cada ingrediente busca su insumo por nombre sin distinguir mayúsculas
// ni tildes (de cualquier tipo: p. ej. "Piña" ya existe como salsa); si no existe, lo crea (unidad g, stock 0). Cantidades en gramos para la Mediana (el tamaño las escala).
// Si el insumo existente no es de masa (g, kg, lb; p. ej. está en "und"), se carga 1 de su propia unidad.

const RECETAS = {
  'Hawaiana': [['Piña', 60], ['Jamón', 50], ['Queso', 100]],
  'Pollo Champiñones': [['Pollo', 70], ['Champiñones', 50], ['Queso', 100]],
  'Carnes': [['Pollo', 40], ['Carne', 50], ['Jamón', 40], ['Queso', 100]],
  'Mexicana': [['Carne', 50], ['Chorizo', 40], ['Maíz', 40], ['Jalapeño', 20], ['Queso', 100]],
  'Napolitana': [['Tomate', 60], ['Albahaca', 5], ['Champiñones', 50], ['Queso', 100]],
  'Veleña': [['Bocadillo Veleño', 60], ['Queso', 100]],
  'Peperoni': [['Peperoni', 50], ['Tocineta', 40], ['Queso', 100]],
};
const MASA = new Set(['g', 'kg', 'lb']);

/** Minúsculas y sin tildes, para comparar nombres. */
const clave = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/**
 * Siembra los ingredientes de los tipos de pizza sin ingredientes. Idempotente.
 * La reutiliza la carga inicial (seeds/01_inicial.js).
 * @param {import('knex').Knex} knex
 */
export async function sembrarIngredientesPizza(knex) {
  const insumos = new Map((await knex('insumos').select('id', 'nombre', 'unidad')).map(i => [clave(i.nombre), i]));
  for (const [tipo, receta] of Object.entries(RECETAS)) {
    const plato = await knex('platos').where({ nombre: `Pizza ${tipo}` }).first('id');
    if (!plato) continue;
    if (await knex('plato_ingredientes').where({ plato_id: plato.id }).first('insumo_id')) continue;
    for (const [nombre, gramos] of receta) {
      let ins = insumos.get(clave(nombre));
      if (!ins) {
        const [id] = await knex('insumos').insert({ nombre, tipo: 'insumo', unidad: 'g', stock: 0, stock_referencia: 0, costo: 0 });
        ins = { id, nombre, unidad: 'g' };
        insumos.set(clave(nombre), ins);
      }
      const masa = MASA.has(ins.unidad);
      await knex('plato_ingredientes').insert({ plato_id: plato.id, insumo_id: ins.id, cantidad: masa ? gramos : 1, unidad: masa ? 'g' : null });
    }
  }
}

/** @param {import('knex').Knex} knex */
export async function up(knex) {
  await sembrarIngredientesPizza(knex);
}

// Sin down destructivo: la cocina puede haber editado las recetas.
/** @param {import('knex').Knex} knex */
export async function down() {}
