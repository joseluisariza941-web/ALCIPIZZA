// Jerarquía de pizzas: categoría "Pizzas" → tipo de pizza (un plato por tipo) → tamaño (variante con precio).
// El tamaño ya existe como variante del plato (precio propio y factor de consumo de ingredientes), así que
// solo se siembran los datos. Solo agrega, y solo lo que falta: si ya existe la categoría o un plato con el
// mismo nombre (aunque esté archivado o en otra categoría) se deja tal cual.
// Los tipos nacen INACTIVOS y con precio 0: la cocina completa precios e ingredientes antes de activarlos.

const TIPOS = ['Hawaiana', 'Pollo Champiñones', 'Carnes', 'Mexicana', 'Napolitana', 'Veleña', 'Peperoni'];
// Consumo respecto a la receta (que se define para la Mediana): Personal 0.5, Mediana 1, Familiar 1.5.
const TAMANOS = [['Personal', 0.5], ['Mediana', 1], ['Familiar', 1.5]];

/**
 * Crea lo que falte (categoría "Pizzas", un plato por tipo y sus 3 tamaños). Idempotente: no toca nada existente.
 * La reutiliza la carga inicial (seeds/01_inicial.js) para las instalaciones nuevas.
 * @param {import('knex').Knex} knex
 */
export async function sembrarPizzas(knex) {
  let cat = await knex('categorias').where({ nombre: 'Pizzas' }).first('id');
  if (!cat) {
    const [{ m }] = await knex('categorias').max({ m: 'orden' });
    const [id] = await knex('categorias').insert({ nombre: 'Pizzas', orden: (m ?? -1) + 1 });
    cat = { id };
  }
  const [{ mo }] = await knex('platos').max({ mo: 'orden' });
  let orden = (mo ?? -1) + 1;
  for (const tipo of TIPOS) {
    const nombre = `Pizza ${tipo}`;
    const existe = await knex('platos').whereIn('nombre', [nombre, tipo]).where({ categoria_id: cat.id }).first('id');
    if (existe || await knex('platos').where({ nombre }).first('id')) continue;
    const [id] = await knex('platos').insert({ categoria_id: cat.id, nombre, emoji: '🍕', activo: false, orden: orden++ });
    await knex('plato_variantes').insert(TAMANOS.map(([n, m], i) => ({ plato_id: id, nombre: n, precio: 0, multiplicador: m, orden: i })));
  }
}

/** @param {import('knex').Knex} knex */
export async function up(knex) {
  // Base vacía (instalación nueva): la carga inicial trae el menú y luego llama a sembrarPizzas.
  if (!(await knex('platos').first('id'))) return;
  await sembrarPizzas(knex);
}

// Sin down destructivo: los platos pueden tener ya pedidos, precios e ingredientes cargados por la cocina.
/** @param {import('knex').Knex} knex */
export async function down() {}
