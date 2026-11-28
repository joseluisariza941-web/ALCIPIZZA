// Fotos de platos y bebidas: la columna de 500 caracteres no alcanza para una imagen en
// data URL (el menú ahora admite fotos más grandes y GIF animados). Compatible con MySQL 8.4
// y MariaDB 11.8.

/** @param {import('knex').Knex} knex */
export async function up(knex) {
  await knex.raw('ALTER TABLE `platos` MODIFY `imagen_url` LONGTEXT NULL');
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  // Vuelve al largo anterior. Lo que no quepa en 500 se recorta para no romper la migración.
  await knex.raw('UPDATE `platos` SET `imagen_url` = LEFT(`imagen_url`, 500) WHERE CHAR_LENGTH(`imagen_url`) > 500');
  await knex.raw('ALTER TABLE `platos` MODIFY `imagen_url` VARCHAR(500) NULL');
}
