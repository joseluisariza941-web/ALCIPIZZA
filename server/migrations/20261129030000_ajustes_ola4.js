// Ola 4 de ajustes: sonidos de aviso propios (guardados en la base, nunca como archivos) y valores
// iniciales de redes sociales, pedidos web, domicilio mínimo y colores de mesa en la configuración.
// Solo agrega. Compatible con MySQL 8.4 y MariaDB 11.8.

export const REDES_INICIALES = {
  facebook: 'https://www.facebook.com/alcipi',
  instagram: 'https://www.instagram.com/alci.pizza/',
  ubicacionTexto: 'Calle 4, Güepsa, Santander',
  ubicacionUrl: 'https://maps.app.goo.gl/RMeGi2dnmzTygJXh7',
  resenaUrl: 'https://search.google.com/local/writereview?placeid=ChIJYwNZh537QY4RdLwPcOnLwBU',
};

/** @param {import('knex').Knex} knex */
export async function up(knex) {
  await knex.schema.createTable('sonidos', t => {
    t.increments('id');
    t.string('nombre', 60).notNullable();
    t.string('mime', 40).notNullable();
    t.specificType('audio', 'LONGTEXT').notNullable(); // data URL del audio (máximo ~8 MB)
    t.timestamp('creado_en').notNullable().defaultTo(knex.fn.now());
    t.timestamp('eliminado_en').nullable(); // archivado: no se borra
  });

  const fila = await knex('config').where({ clave: 'general' }).first();
  if (fila) {
    const cfg = typeof fila.valor === 'string' ? JSON.parse(fila.valor) : (fila.valor || {});
    const nuevo = {
      ...cfg,
      redes: { ...REDES_INICIALES, ...(cfg.redes || {}) },
      pedidosWebActivos: cfg.pedidosWebActivos ?? true,
      domicilioMinimo: cfg.domicilioMinimo ?? 0,
      mesaColores: cfg.mesaColores ?? {},
    };
    await knex('config').where({ clave: 'general' }).update({ valor: JSON.stringify(nuevo) });
  }
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTableIfExists('sonidos');
}
