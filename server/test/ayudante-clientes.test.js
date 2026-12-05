import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { abrirLocal, agente, db, entrar, entrarComo, instantanea, prepararUsuario, send, testApp } from './helpers.js';

// Ola 1 v5: rol ayudante, PUT/DELETE de clientes y reinicio de puntos y de promociones.
const app = testApp();
let restaurar, admin, ana, menu;
const dia = (delta = 0) => new Date(Date.now() - 5 * 3600e3 + delta * 86400e3).toISOString().slice(0, 10);
const hamb = () => menu.find(p => p.nombre === 'Hamburguesa');
const item = () => ({ platoId: hamb().id, varianteId: hamb().variantes[0].id });
const CEL = '3001230001';
const CEL2 = '3001230002';

beforeAll(async () => {
  restaurar = await instantanea();
  await abrirLocal();
  menu = (await request(app).get('/api/menu')).body;
  admin = await entrarComo(app, 'admin');
  ana = await entrarComo(app, 'ana');
});
afterAll(async () => { await restaurar(); await db.destroy(); });

describe('Rol ayudante', () => {
  let luz;
  const nuevoPedido = (o = {}) => send(ana, 'post', '/api/pedidos', { destino: 'Mesa 2', cliente: 'Dato privado', telefono: '3009998888', items: [item()], ...o }).expect(201);

  it('cocina crea ayudantes; la mesera no; un rol inválido se rechaza', async () => {
    await send(ana, 'post', '/api/usuarios', { usuario: 'luz', nombre: 'Luz', clave: 'Secreta-123', rol: 'ayudante' }).expect(403);
    const r = await send(admin, 'post', '/api/usuarios', { usuario: 'luz', nombre: 'Luz', clave: 'Secreta-123', rol: 'ayudante' }).expect(201);
    expect(r.body).toMatchObject({ usuario: 'luz', rol: 'ayudante' });
    await send(admin, 'post', '/api/usuarios', { usuario: 'otro', nombre: 'Otro', clave: 'Secreta-123', rol: 'cocina' }).expect(403);
    await send(admin, 'post', '/api/usuarios', { usuario: 'raro', nombre: 'Raro', clave: 'Secreta-123', rol: 'chef' }).expect(400);
    expect((await admin.get('/api/usuarios')).body.map(u => u.usuario)).toContain('luz');
    await prepararUsuario('luz', 'Luz-Prueba-123');
    luz = await entrar(app, 'luz', 'Luz-Prueba-123');
  });

  it('ve solo los pedidos en curso y sin precios ni datos del cliente', async () => {
    const nuevo = (await nuevoPedido()).body.pedido;
    const cobrado = (await nuevoPedido()).body.pedido;
    await send(admin, 'patch', `/api/pedidos/${cobrado.id}/estado`, { estado: 'entregado' }).expect(200);
    const lista = (await luz.get('/api/pedidos').expect(200)).body;
    expect(lista.map(p => p.id)).toContain(nuevo.id);
    expect(lista.map(p => p.id)).not.toContain(cobrado.id);
    const p = lista.find(x => x.id === nuevo.id);
    expect(p).toMatchObject({ id: nuevo.id, estado: 'nuevo', destino: 'Mesa 2' });
    for (const campo of ['total', 'subtotal', 'telefono', 'direccion', 'metodoPago', 'celular', 'pagoEstado', 'token']) expect(p).not.toHaveProperty(campo);
    expect(p.items[0]).toHaveProperty('nombre');
    expect(p.items[0]).toHaveProperty('cantidad');
    expect(p.items[0]).toHaveProperty('salsasQuitadas');
    for (const campo of ['precioUnitario', 'precio', 'subtotal']) expect(p.items[0]).not.toHaveProperty(campo);
  });

  it('solo puede pasar a preparando o listo; no cobra, no cancela, no entrega', async () => {
    const p = (await nuevoPedido()).body.pedido;
    await send(luz, 'patch', `/api/pedidos/${p.id}/estado`, { estado: 'cancelado' }).expect(403);
    await send(luz, 'patch', `/api/pedidos/${p.id}/estado`, { estado: 'entregado' }).expect(403);
    await send(luz, 'patch', `/api/pedidos/${p.id}/estado`, { estado: 'preparando' }).expect(200);
    await send(luz, 'patch', `/api/pedidos/${p.id}/estado`, { estado: 'listo' }).expect(200);
    expect((await db('pedidos').where({ id: p.id }).first()).estado).toBe('listo');
    await send(luz, 'post', `/api/pedidos/${p.id}/pago`, { metodoPago: 'ef' }).expect(403);
    // Un pedido ya entregado no se puede mover.
    await send(admin, 'patch', `/api/pedidos/${p.id}/estado`, { estado: 'entregado' }).expect(200);
    await send(luz, 'patch', `/api/pedidos/${p.id}/estado`, { estado: 'preparando' }).expect(403);
  });

  it('no entra a la administración ni a los reportes ni a crear pedidos', async () => {
    for (const ruta of ['/api/reportes/ventas', '/api/admin/platos', '/api/compras', '/api/facturas', '/api/puntos/clientes', '/api/bitacora']) {
      await luz.get(ruta).expect(403);
    }
    await send(luz, 'post', '/api/pedidos', { destino: 'Mesa 1', items: [item()] }).expect(403);
    await send(luz, 'delete', '/api/usuarios/1').expect(403);
  });

  it('cocina puede borrar al ayudante de verdad', async () => {
    const fila = await db('usuarios').where({ usuario: 'luz' }).first();
    await send(admin, 'delete', `/api/usuarios/${fila.id}`).expect(200);
    expect(await db('usuarios').where({ usuario: 'luz' }).first()).toBeUndefined();
  });
});

describe('Clientes: editar y eliminar', () => {
  const crear = async (cel, nombre, saldo = 50) => {
    await db('puntos_clientes').insert({ celular: cel, nombre, saldo });
    await db('puntos_movimientos').insert({ celular: cel, tipo: 'ganado', puntos: saldo });
  };

  it('PUT cambia el nombre y se puede dejar vacío', async () => {
    await crear(CEL, 'Ana');
    const r = await send(admin, 'put', `/api/admin/clientes/${CEL}`, { nombre: 'Ana María' }).expect(200);
    expect(r.body).toMatchObject({ celular: CEL, nombre: 'Ana María', saldo: 50 });
    const v = await send(admin, 'put', `/api/admin/clientes/${CEL}`, { nombre: '' }).expect(200);
    expect(v.body.nombre).toBeNull();
  });

  it('PUT cambia el celular y arrastra movimientos y pedidos; no pisa a otro cliente', async () => {
    await crear(CEL2, 'Otro', 10);
    const p = (await send(ana, 'post', '/api/pedidos', { destino: 'Mesa 1', celular: CEL, items: [item()] }).expect(201)).body.pedido;
    await send(admin, 'put', `/api/admin/clientes/${CEL}`, { celular: CEL2 }).expect(409);
    const r = await send(admin, 'put', `/api/admin/clientes/${CEL}`, { celular: '+57 300 123 0003' }).expect(200);
    expect(r.body.celular).toBe('3001230003');
    expect(await db('puntos_clientes').where({ celular: CEL }).first()).toBeUndefined();
    expect((await db('puntos_movimientos').where({ celular: '3001230003' })).length).toBe(1);
    expect((await db('pedidos').where({ id: p.id }).first()).celular).toBe('3001230003');
    await send(admin, 'put', '/api/admin/clientes/3001230003', { celular: 'abc' }).expect(400);
    await send(admin, 'put', '/api/admin/clientes/3001230003', {}).expect(400);
    await send(admin, 'put', '/api/admin/clientes/3009990000', { nombre: 'X' }).expect(404);
  });

  it('solo cocina edita y borra clientes', async () => {
    await send(ana, 'put', `/api/admin/clientes/${CEL2}`, { nombre: 'Hack' }).expect(403);
    await send(ana, 'delete', `/api/admin/clientes/${CEL2}`).expect(403);
    await send(await agente(app), 'delete', `/api/admin/clientes/${CEL2}`).expect(401);
  });

  it('DELETE borra el cliente y sus movimientos; la factura cobrada conserva el celular', async () => {
    const cobrado = (await send(ana, 'post', '/api/pedidos', { destino: 'Mesa 1', celular: CEL2, items: [item()] }).expect(201)).body.pedido;
    await send(admin, 'post', `/api/pedidos/${cobrado.id}/pago`, { metodoPago: 'ef' }).expect(200);
    const pendiente = (await send(ana, 'post', '/api/pedidos', { destino: 'Mesa 2', celular: CEL2, items: [item()] }).expect(201)).body.pedido;
    await send(admin, 'delete', `/api/admin/clientes/${CEL2}`).expect(200, { ok: true });
    expect(await db('puntos_clientes').where({ celular: CEL2 }).first()).toBeUndefined();
    expect(await db('puntos_movimientos').where({ celular: CEL2 })).toHaveLength(0);
    expect((await db('pedidos').where({ id: cobrado.id }).first()).celular).toBe(CEL2);
    expect((await db('pedidos').where({ id: pendiente.id }).first()).celular).toBeNull();
    await send(admin, 'delete', `/api/admin/clientes/${CEL2}`).expect(404);
  });
});

describe('Reiniciar puntos y promociones', () => {
  it('puntos/reiniciar exige cocina y BORRAR; borra movimientos y deja saldos en 0 sin borrar clientes', async () => {
    await db('puntos_movimientos').del();
    await db('puntos_clientes').del();
    await db('puntos_clientes').insert([{ celular: CEL, nombre: 'Ana', saldo: 70 }, { celular: CEL2, nombre: 'Luis', saldo: 5 }]);
    await db('puntos_movimientos').insert([{ celular: CEL, tipo: 'ganado', puntos: 70 }, { celular: CEL2, tipo: 'ganado', puntos: 5 }]);
    await send(ana, 'post', '/api/admin/puntos/reiniciar', { confirmar: 'BORRAR' }).expect(403);
    await send(admin, 'post', '/api/admin/puntos/reiniciar', {}).expect(400);
    await send(admin, 'post', '/api/admin/puntos/reiniciar', { confirmar: 'borrar' }).expect(400);
    expect((await db('puntos_movimientos').count({ n: '*' }).first()).n).toBe(2);
    const r = await send(admin, 'post', '/api/admin/puntos/reiniciar', { confirmar: 'BORRAR' }).expect(200);
    expect(r.body).toMatchObject({ ok: true, movimientos: 2, clientes: 2 });
    expect((await db('puntos_movimientos').count({ n: '*' }).first()).n).toBe(0);
    const filas = await db('puntos_clientes').orderBy('celular');
    expect(filas.map(f => [f.celular, Number(f.saldo)])).toEqual([[CEL, 0], [CEL2, 0]]);
    const est = (await admin.get('/api/puntos/estadisticas').expect(200)).body;
    expect(est).toMatchObject({ emitidos: 0, canjeados: 0, saldoTotal: 0 });
  });

  it('promociones/reiniciar exige cocina y BORRAR; deja las promociones y reinicia las estadísticas', async () => {
    const promo = (await send(admin, 'post', '/api/promociones', {
      nombre: 'Promo Reinicio', tipo: 'porcentaje', alcance: 'total', valor: 10, inicio: dia(-1), fin: dia(1),
    }).expect(201)).body;
    const p = (await send(ana, 'post', '/api/pedidos', { destino: 'Mesa 4', items: [item()] }).expect(201)).body.pedido;
    expect((await db('pedidos').where({ id: p.id }).first()).promocion_id).toBe(promo.id);
    const combo = (await send(admin, 'post', '/api/combos', { nombre: 'Combo Reinicio', precio: 20000, platos: [{ platoId: item().platoId, varianteId: item().varianteId, cantidad: 1 }] }).expect(201)).body;
    const pc = (await send(ana, 'post', '/api/pedidos', { destino: 'Mesa 6', items: [{ comboId: combo.id }] }).expect(201)).body.pedido;
    const abierto = (await send(ana, 'post', '/api/pedidos', { destino: 'Mesa 7', items: [{ comboId: combo.id }] }).expect(201)).body.pedido;
    const enCurso = await db('pedidos').where({ id: abierto.id }).first();
    expect(enCurso.promocion_id).toBe(promo.id);
    // p y pc se cierran (cobrados y entregados); `abierto` sigue en curso.
    for (const x of [p, pc]) {
      await send(admin, 'post', `/api/pedidos/${x.id}/pago`, { metodoPago: 'ef' }).expect(200);
      await send(admin, 'patch', `/api/pedidos/${x.id}/estado`, { estado: 'entregado' }).expect(200);
    }
    const totalAntes = Number((await db('pedidos').where({ id: p.id }).first()).total);
    await db('config').insert({ clave: 'promos_reinicio', valor: JSON.stringify('2000-01-01 00:00:00') });
    const antes = (await admin.get('/api/promociones/estadisticas').expect(200)).body;
    expect(antes.promociones.pedidos).toBeGreaterThan(0);
    expect(antes.combos.unidades).toBe(2);

    await send(ana, 'post', '/api/admin/promociones/reiniciar', { confirmar: 'BORRAR' }).expect(403);
    await send(admin, 'post', '/api/admin/promociones/reiniciar', {}).expect(400);
    const r = await send(admin, 'post', '/api/admin/promociones/reiniciar', { confirmar: 'BORRAR' }).expect(200);
    expect(r.body).toMatchObject({ ok: true });
    expect(r.body.pedidos).toBeGreaterThan(0);

    const fila = await db('pedidos').where({ id: p.id }).first();
    expect(fila.promocion_id).toBeNull();
    expect(fila.promocion_nombre).toBeNull();
    expect(Number(fila.descuento_promo)).toBe(0);
    expect(Number(fila.total)).toBe(totalAntes); // el total cobrado no cambia
    expect(await db('combos').where({ id: combo.id }).first()).toBeTruthy(); // el combo configurado se queda
    expect((await db('pedido_items').where({ pedido_id: pc.id }).first()).combo_id).toBeNull();
    expect((await db('pedido_item_combo').whereIn('item_id', db('pedido_items').where({ pedido_id: pc.id }).select('id')).count({ n: '*' }).first()).n).toBe(0);
    // El pedido en curso no se toca: conserva promoción, combo y componentes (para reponer inventario si se cancela).
    const sigue = await db('pedidos').where({ id: abierto.id }).first();
    expect(sigue.promocion_id).toBe(promo.id);
    expect(Number(sigue.descuento_promo)).toBeGreaterThan(0);
    const itAbierto = await db('pedido_items').where({ pedido_id: abierto.id }).first();
    expect(itAbierto.combo_id).toBe(combo.id);
    expect((await db('pedido_item_combo').where({ item_id: itAbierto.id }).count({ n: '*' }).first()).n).toBeGreaterThan(0);
    expect(await db('config').where({ clave: 'promos_reinicio' }).first()).toBeUndefined();
    expect(await db('promociones').where({ id: promo.id }).first()).toBeTruthy();
    const tras = (await admin.get('/api/promociones/estadisticas').expect(200)).body;
    expect(tras.promociones.pedidos).toBe(1); // solo queda el pedido en curso
    expect(tras.combos.unidades).toBe(1);
    // Al cerrar también el pedido en curso y reiniciar de nuevo, todo queda en cero.
    await send(admin, 'post', `/api/pedidos/${abierto.id}/pago`, { metodoPago: 'ef' }).expect(200);
    await send(admin, 'patch', `/api/pedidos/${abierto.id}/estado`, { estado: 'entregado' }).expect(200);
    await send(admin, 'post', '/api/admin/promociones/reiniciar', { confirmar: 'BORRAR' }).expect(200);
    const cero = (await admin.get('/api/promociones/estadisticas').expect(200)).body;
    expect(cero.promociones).toMatchObject({ pedidos: 0, descuentoTotal: 0, porPromocion: [] });
    expect(cero.combos).toMatchObject({ unidades: 0, ingresos: 0, estrella: null, porCombo: [] });
    expect(cero.promociones).toMatchObject({ ingresos: 0, porcentajePedidos: 0, ticketPromedioConPromo: 0 });
    // Un pedido nuevo vuelve a contar desde cero.
    await send(ana, 'post', '/api/pedidos', { destino: 'Mesa 5', items: [item()] }).expect(201);
    expect((await admin.get('/api/promociones/estadisticas').expect(200)).body.promociones.pedidos).toBe(1);
  });
});
