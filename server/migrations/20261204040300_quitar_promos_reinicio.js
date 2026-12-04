// "Reiniciar Promociones" ahora borra de verdad las estadísticas (sin fecha de corte): se quita la clave vieja de config.

/** @param {import('knex').Knex} knex */
export async function up(knex) {
  await knex('config').where({ clave: 'promos_reinicio' }).del();
}

// Sin down: la clave ya no se usa.
/** @param {import('knex').Knex} knex */
export async function down() {}
