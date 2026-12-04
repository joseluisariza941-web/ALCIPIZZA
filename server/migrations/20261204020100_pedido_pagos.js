// Pago mixto: un pedido puede cobrarse con varios métodos (cada uno con su monto). `pedidos.metodo_pago` se
// conserva (queda con el primer método) por compatibilidad. Solo agrega. Rellena los pedidos ya cobrados con un
// pago por el total y su método.

/** @param {import('knex').Knex} knex */
export async function up(knex) {
  await knex.schema.createTable('pedido_pagos', t => {
    t.increments('id');
    t.integer('pedido_id').unsigned().notNullable().references('pedidos.id').onDelete('CASCADE');
    t.string('metodo_pago', 10).notNullable(); // código de metodos_pago (sin llave: el método puede archivarse)
    t.decimal('monto', 12, 2).notNullable();
    t.index(['pedido_id']);
  });
  await knex.raw(`INSERT INTO pedido_pagos (pedido_id, metodo_pago, monto)
    SELECT p.id, p.metodo_pago, p.total FROM pedidos p
    WHERE p.pago_estado = 'pagado' AND p.metodo_pago IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM pedido_pagos x WHERE x.pedido_id = p.id)`);
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTableIfExists('pedido_pagos');
}
