// Borrado real: borra de verdad todo lo que hasta hoy estaba archivado o eliminado "lógicamente"
// (archivado_en / eliminado_en no nulos). A partir de esta versión la API borra las filas y ya no lee
// ni escribe esas columnas, que se quitarán en una versión siguiente (por eso aquí NO se tocan).
// Se hace en el orden de las llaves foráneas y es compatible con el código anterior (solo borra filas).
// Compatible con MySQL 8.4 y MariaDB 11.8. Haz un respaldo antes de correrla: no tiene vuelta atrás.

/**
 * Tablas con `eliminado_en` que se purgan al final. Las llaves foráneas hacen el resto:
 * platos → variantes, ingredientes, salsas, extras y promociones del plato (CASCADE) y pedidos (plato_id SET NULL);
 * extras → plato_extras (CASCADE) y pedido_item_extras (SET NULL); combos → combo_platos (CASCADE) y
 * pedido_items.combo_id (SET NULL); surtidores, usuarios y métodos de pago → SET NULL en lo que los nombraba.
 */
const TABLAS_ELIMINADAS = ['platos', 'extras', 'surtidores', 'promociones', 'combos', 'sonidos', 'usuarios', 'metodos_pago'];

/** @param {import('knex').Knex} knex */
export async function up(knex) {
  const fuera = {};
  const borrar = async (tabla, cond) => { fuera[tabla] = (fuera[tabla] ?? 0) + await knex(tabla).whereRaw(cond).del(); };

  // 1. Pedidos archivados (reinicio de reportes): se van con sus ítems, extras, salsas, "sin" y componentes de combo
  //    (CASCADE). Los movimientos de puntos solo pierden el número de pedido (SET NULL).
  await borrar('pedidos', 'archivado_en IS NOT NULL');
  // 2. Compras archivadas o anuladas.
  await borrar('compras', 'archivado_en IS NOT NULL OR eliminado_en IS NOT NULL');
  // 3. Bitácora archivada.
  await borrar('bitacora', 'archivado_en IS NOT NULL');

  // 4. Insumos eliminados. Una compra viva o una receta que aún los nombrara frenaría el borrado (RESTRICT):
  //    se quitan antes (la API ya los ocultaba). Las salsas de los platos se van por CASCADE y los extras
  //    que los descontaban quedan sin insumo (SET NULL).
  const eliminados = () => knex('insumos').whereNotNull('eliminado_en').select('id');
  fuera.plato_ingredientes = await knex('plato_ingredientes').whereIn('insumo_id', eliminados()).del();
  await knex('compras').whereIn('insumo_id', eliminados()).del().then(n => { fuera.compras += n; });
  await borrar('insumos', 'eliminado_en IS NOT NULL');

  // 5. Medidas archivadas: solo las que ningún insumo, compra, receta o extra usa (las demás se quedan activas
  //    para no dejar datos con una unidad desconocida). Se compara en binario: las bases de producción mezclan
  //    colaciones entre tablas.
  const sinUso = tabla => `NOT EXISTS (SELECT 1 FROM \`${tabla}\` WHERE unidad IS NOT NULL
    AND unidad COLLATE utf8mb4_bin = \`unidades_medida\`.codigo COLLATE utf8mb4_bin)`;
  fuera.unidades_medida = await knex('unidades_medida').whereNotNull('eliminado_en')
    .whereRaw(['insumos', 'compras', 'plato_ingredientes', 'extras'].map(sinUso).join(' AND ')).del();

  // 6. El resto de tablas con `eliminado_en`.
  for (const tabla of TABLAS_ELIMINADAS) await borrar(tabla, 'eliminado_en IS NOT NULL');

  // Las sesiones de usuarios borrados ya no sirven.
  await knex.raw("DELETE FROM sessions WHERE JSON_VALID(data) AND JSON_EXTRACT(data, '$.userId') IS NOT NULL"
    + " AND JSON_EXTRACT(data, '$.userId') NOT IN (SELECT id FROM usuarios)");

  for (const [tabla, n] of Object.entries(fuera)) if (n) console.log(`  purga: ${tabla} -> ${n} filas`);
}

// Sin down: lo borrado no se puede recuperar (por eso el respaldo previo es obligatorio).
/** @param {import('knex').Knex} knex */
export async function down() {}
