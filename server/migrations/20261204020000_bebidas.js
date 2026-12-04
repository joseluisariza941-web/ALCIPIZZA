// Bebidas: tipos de bebida (con multimedia), insumos de tipo "bebida" con tipo y tamaño, y bebidas a la venta
// (plato ligado a un tipo y variantes ligadas a un insumo-bebida). Solo agrega: no quita columnas del código anterior.
// La multimedia vive en la base (data URL en LONGTEXT), igual que la de combos y promociones.

const TIPOS = ['Quatro', 'Coca-Cola', 'Sprite', 'Pepsi', 'Jugos', 'Postobon', 'Aguas/Soda'];

/** Siembra los tipos de bebida que falten (idempotente: no toca los existentes). @param {import('knex').Knex} knex */
async function sembrarTipos(knex) {
  const [{ m }] = await knex('tipos_bebida').max({ m: 'orden' });
  let orden = (m ?? -1) + 1;
  for (const nombre of TIPOS) {
    if (await knex('tipos_bebida').where({ nombre }).first('id')) continue;
    await knex('tipos_bebida').insert({ nombre, orden: orden++ });
  }
}

/**
 * Siembra los tipos de bebida y la categoría "Bebidas" que falten. Idempotente: no toca nada existente.
 * La reutiliza la carga inicial (seeds/01_inicial.js) para las instalaciones nuevas.
 * @param {import('knex').Knex} knex
 */
export async function sembrarBebidas(knex) {
  await sembrarTipos(knex);
  if (!(await knex('categorias').whereRaw("LOWER(nombre) IN ('bebidas', 'bebida')").first('id'))) {
    const [{ mc }] = await knex('categorias').max({ mc: 'orden' });
    await knex('categorias').insert({ nombre: 'Bebidas', orden: (mc ?? -1) + 1 });
  }
}

/** @param {import('knex').Knex} knex */
export async function up(knex) {
  await knex.schema.createTable('tipos_bebida', t => {
    t.increments('id');
    t.string('nombre', 60).notNullable().unique();
    t.enu('media_tipo', ['imagen', 'video', 'gif']).nullable();
    t.integer('media_version').unsigned().notNullable().defaultTo(0); // cambia al subir otra multimedia (rompe la caché)
    t.smallint('orden').notNullable().defaultTo(0);
    t.boolean('activo').notNullable().defaultTo(true);
    t.timestamp('creado_en').notNullable().defaultTo(knex.fn.now());
  });
  await knex.raw('ALTER TABLE `tipos_bebida` ADD COLUMN `media_url` LONGTEXT NULL AFTER `nombre`');

  await knex.raw("ALTER TABLE `insumos` MODIFY COLUMN `tipo` ENUM('insumo','salsa','bebida') NOT NULL DEFAULT 'insumo'");
  await knex.schema.alterTable('insumos', t => {
    t.integer('tipo_bebida_id').unsigned().nullable().references('tipos_bebida.id').onDelete('RESTRICT');
    t.string('tamano', 40).nullable(); // texto libre: "237 ml", "1.5 L"
  });

  await knex.schema.alterTable('platos', t => {
    t.integer('tipo_bebida_id').unsigned().nullable().references('tipos_bebida.id').onDelete('RESTRICT');
  });
  // Cada tamaño de una bebida a la venta se liga a un insumo-bebida: consume 1 und por venta.
  await knex.schema.alterTable('plato_variantes', t => {
    t.integer('insumo_id').unsigned().nullable().references('insumos.id').onDelete('SET NULL');
  });

  // Base vacía (instalación nueva): la carga inicial trae el menú (con su categoría Bebidas) y luego llama a sembrarBebidas.
  if (!(await knex('platos').first('id'))) return sembrarTipos(knex);
  await sembrarBebidas(knex);
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.alterTable('plato_variantes', t => {
    t.dropForeign(['insumo_id']);
    t.dropColumn('insumo_id');
  });
  await knex.schema.alterTable('platos', t => {
    t.dropForeign(['tipo_bebida_id']);
    t.dropColumn('tipo_bebida_id');
  });
  await knex('insumos').where({ tipo: 'bebida' }).update({ tipo: 'insumo' });
  await knex.schema.alterTable('insumos', t => {
    t.dropForeign(['tipo_bebida_id']);
    t.dropColumn('tipo_bebida_id');
    t.dropColumn('tamano');
  });
  await knex.raw("ALTER TABLE `insumos` MODIFY COLUMN `tipo` ENUM('insumo','salsa') NOT NULL DEFAULT 'insumo'");
  await knex.schema.dropTableIfExists('tipos_bebida');
}
