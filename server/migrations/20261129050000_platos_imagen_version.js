// Multimedia de platos servida desde /api/public/medios/plato/{id}?v=N: la versión cambia al subir otra
// imagen, GIF o video (rompe la caché del navegador). Solo agrega: no borra ni cambia datos existentes.

/** @param {import('knex').Knex} knex */
export async function up(knex) {
  await knex.raw('ALTER TABLE `platos` ADD COLUMN `imagen_version` INT UNSIGNED NOT NULL DEFAULT 0');
  await knex.raw('UPDATE `platos` SET `imagen_version` = 1 WHERE `imagen_url` IS NOT NULL');
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.raw('ALTER TABLE `platos` DROP COLUMN `imagen_version`');
}
