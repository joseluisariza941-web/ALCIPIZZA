// Pizzas combinadas y combos personalizables en los pedidos. Solo agrega.
//  - pedido_item_sabores: los tipos de pizza de un ítem (copia del nombre) y la fracción de cada uno (1/N).
//  - pedido_items.preparacion: nombre de la preparación elegida (copia: la preparación puede editarse o borrarse).
//  - Combos: cada componente guarda lo que el cliente quitó (insumos), las salsas elegidas y una nota.
// Todas las llaves hacia pedido_items / pedido_item_combo son CASCADE: "Reiniciar reportes" borra los pedidos.

/** @param {import('knex').Knex} knex */
export async function up(knex) {
  await knex.schema.createTable('pedido_item_sabores', t => {
    t.increments('id');
    t.integer('item_id').unsigned().notNullable().references('pedido_items.id').onDelete('CASCADE');
    t.integer('plato_id').unsigned().nullable().references('platos.id').onDelete('SET NULL');
    t.string('nombre', 120).notNullable();
    t.decimal('fraccion', 6, 5).notNullable();
    t.index(['item_id']);
  });
  await knex.raw('ALTER TABLE `pedido_items` ADD COLUMN `preparacion` VARCHAR(60) NULL');
  await knex.raw('ALTER TABLE `pedido_item_combo` ADD COLUMN `nota` VARCHAR(300) NULL');
  await knex.schema.createTable('pedido_item_combo_sin', t => {
    t.increments('id');
    t.integer('componente_id').unsigned().notNullable().references('pedido_item_combo.id').onDelete('CASCADE');
    t.string('ingrediente', 120).notNullable();
    t.index(['componente_id']);
  });
  await knex.schema.createTable('pedido_item_combo_salsas', t => {
    t.increments('id');
    t.integer('componente_id').unsigned().notNullable().references('pedido_item_combo.id').onDelete('CASCADE');
    t.string('salsa', 120).notNullable();
    t.index(['componente_id']);
  });
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTableIfExists('pedido_item_combo_salsas');
  await knex.schema.dropTableIfExists('pedido_item_combo_sin');
  await knex.raw('ALTER TABLE `pedido_item_combo` DROP COLUMN `nota`');
  await knex.raw('ALTER TABLE `pedido_items` DROP COLUMN `preparacion`');
  await knex.schema.dropTableIfExists('pedido_item_sabores');
}
