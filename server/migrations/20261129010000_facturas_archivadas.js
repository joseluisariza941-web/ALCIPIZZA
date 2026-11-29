// Archivado del historial de facturas, independiente del reinicio de reportes: nada se borra.

/** @param {import('knex').Knex} knex */
export async function up(knex) {
  await knex.schema.alterTable('pedidos', t => {
    t.timestamp('facturas_archivado_en').nullable().index();
  });
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.alterTable('pedidos', t => {
    t.dropIndex(['facturas_archivado_en']);
    t.dropColumn('facturas_archivado_en');
  });
}
