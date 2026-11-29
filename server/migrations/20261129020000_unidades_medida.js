// Medidas personalizadas: unidades que el negocio agrega a las básicas (und, g, kg, lb, L, ml).
// Cada una pertenece a una familia (und, masa, volumen u otra propia) y trae su factor frente
// a la unidad base de esa familia (und, g o ml). Se archivan, nunca se borran. Solo agrega.

/** @param {import('knex').Knex} knex */
export async function up(knex) {
  await knex.schema.createTable('unidades_medida', t => {
    t.increments('id');
    t.string('codigo', 10).notNullable().unique(); // abreviatura: lo que se guarda en insumos, compras, recetas y extras
    t.string('nombre', 60).notNullable();
    t.string('familia', 30).notNullable(); // und | masa | volumen | nombre propio (en minúscula)
    t.decimal('factor', 18, 6).notNullable().defaultTo(1); // cuántas unidades base de la familia vale 1 de esta
    t.timestamp('creado_en').notNullable().defaultTo(knex.fn.now());
    t.timestamp('eliminado_en').nullable().index(); // archivada
  });
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.schema.dropTableIfExists('unidades_medida');
}
