// Rol "ayudante" (ayudante de cocina): ve los pedidos de cocina y los marca en preparación o listos, sin dinero.
// Compatible con MySQL 8.4 y MariaDB 11.8. El código anterior no conoce el rol, pero tampoco lo necesita.

/** @param {import('knex').Knex} knex */
export async function up(knex) {
  await knex.raw("ALTER TABLE `usuarios` MODIFY `rol` ENUM('dev','cocina','mesera','superadmin','ayudante') NOT NULL");
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  // Los ayudantes pasan a mesera para poder volver al enum anterior sin perder las cuentas.
  await knex('usuarios').where({ rol: 'ayudante' }).update({ rol: 'mesera' });
  await knex.raw("ALTER TABLE `usuarios` MODIFY `rol` ENUM('dev','cocina','mesera','superadmin') NOT NULL");
}
