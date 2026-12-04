// Cantidad por ítem del pedido (platos, bebidas y combos). precio_unitario sigue siendo el de una unidad.
// Solo agrega: los pedidos existentes quedan con cantidad 1.

/** @param {import('knex').Knex} knex */
export async function up(knex) {
  await knex.raw('ALTER TABLE `pedido_items` ADD COLUMN `cantidad` INT UNSIGNED NOT NULL DEFAULT 1');
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.raw('ALTER TABLE `pedido_items` DROP COLUMN `cantidad`');
}
