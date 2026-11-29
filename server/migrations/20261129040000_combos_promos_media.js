// Combos dentro de Promociones, multimedia (imagen, video o GIF) en combos y promociones, y el combo
// como ítem de pedido. Solo agrega: no borra ni cambia datos existentes.
// La multimedia vive en la base (data URL en LONGTEXT), nunca en archivos del disco.

/** @param {import('knex').Knex} knex */
export async function up(knex) {
  await knex.schema.createTable('combos', t => {
    t.increments('id');
    t.string('nombre', 80).notNullable();
    t.string('descripcion', 300).nullable();
    t.decimal('precio', 12, 2).notNullable();
    t.enu('media_tipo', ['imagen', 'video', 'gif']).nullable();
    t.integer('media_version').unsigned().notNullable().defaultTo(0); // cambia al subir otra multimedia (rompe la caché)
    t.date('fecha_limite').nullable(); // después de esta fecha (hora de Bogotá) se desactiva solo
    t.boolean('activo').notNullable().defaultTo(true);
    t.integer('orden').notNullable().defaultTo(0);
    t.timestamp('creado_en').notNullable().defaultTo(knex.fn.now());
    t.timestamp('eliminado_en').nullable();
  });
  await knex.raw('ALTER TABLE `combos` ADD COLUMN `media_url` LONGTEXT NULL AFTER `precio`');

  await knex.schema.createTable('combo_platos', t => {
    t.increments('id');
    t.integer('combo_id').unsigned().notNullable().references('combos.id').onDelete('CASCADE');
    t.integer('plato_id').unsigned().notNullable(); // sin llave foránea: si el plato o el tamaño se quita, el combo queda no disponible
    t.integer('variante_id').unsigned().notNullable();
    t.integer('cantidad').unsigned().notNullable().defaultTo(1);
  });

  // Un combo pedido es un ítem más: nombre y precio del combo, con sus componentes copiados al pedido.
  await knex.schema.alterTable('pedido_items', t => {
    t.integer('combo_id').unsigned().nullable().references('combos.id').onDelete('SET NULL');
  });
  await knex.schema.createTable('pedido_item_combo', t => {
    t.increments('id');
    t.integer('item_id').unsigned().notNullable().references('pedido_items.id').onDelete('CASCADE');
    t.integer('plato_id').unsigned().nullable();
    t.integer('variante_id').unsigned().nullable();
    t.string('nombre', 100).notNullable();
    t.string('variante', 60).nullable();
    t.integer('cantidad').unsigned().notNullable().defaultTo(1);
  });

  await knex.schema.alterTable('promociones', t => {
    t.enu('media_tipo', ['imagen', 'video', 'gif']).nullable();
    t.integer('media_version').unsigned().notNullable().defaultTo(0);
  });
  await knex.raw('ALTER TABLE `promociones` ADD COLUMN `media_url` LONGTEXT NULL');
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.alterTable('promociones', t => {
    t.dropColumn('media_url');
    t.dropColumn('media_version');
    t.dropColumn('media_tipo');
  });
  await knex.schema.dropTableIfExists('pedido_item_combo');
  await knex.schema.alterTable('pedido_items', t => {
    t.dropForeign(['combo_id']);
    t.dropColumn('combo_id');
  });
  await knex.schema.dropTableIfExists('combo_platos');
  await knex.schema.dropTableIfExists('combos');
}
