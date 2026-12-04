import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { abrirLocal, agente, db, entrarComo, instantanea, send, testApp } from './helpers.js';

const app = testApp();
let restaurar, admin, ana, menu;
const stock = async n => Number((await db('insumos').where({ nombre: n }).first()).stock);
const hamb = () => menu.find(p => p.nombre === 'Hamburguesa');
const sencilla = () => hamb().variantes[0]; // 14.000
const item = (o = {}) => ({ platoId: hamb().id, varianteId: sencilla().id, ...o });
const web = (items, o = {}) => ({ destino: 'Recoger en local', cliente: 'Juan', telefono: '3001234567', metodoPago: 'nq', items, ...o });
const pedirWeb = async (items, o) => (await send(await agente(app), 'post', '/api/pedidos', web(items, o)).expect(201)).body.pedido;
const pedirMesa = async items => (await send(ana, 'post', '/api/pedidos', { destino: 'Mesa 2', items }).expect(201)).body.pedido;
const dia = (delta = 0) => new Date(Date.now() - 5 * 3600e3 + delta * 86400e3).toISOString().slice(0, 10);
const hoy = () => dia();

beforeAll(async () => {
  restaurar = await instantanea();
  await abrirLocal();
  menu = (await request(app).get('/api/menu')).body;
  admin = await entrarComo(app, 'admin');
  ana = await entrarComo(app, 'ana');
});
afterEach(async () => {
  await db('promociones').del();
  await db('combos').del();
});
afterAll(async () => {
  await restaurar();
  await db('combos').del();
  await db('promociones').del();
  await db.destroy();
});

describe('Cantidad por ítem', () => {
  it('sin cantidad vale 1 y el ítem la devuelve', async () => {
    const p = await pedirMesa([item()]);
    expect(p.items[0]).toMatchObject({ cantidad: 1, precioUnitario: 14000 });
    expect(p.total).toBe(14000);
  });

  it('multiplica precio y total en pedidos web y de mesera (precioUnitario sigue siendo el de una unidad)', async () => {
    const w = await pedirWeb([item({ cantidad: 3 }), item({ cantidad: 2, varianteId: hamb().variantes[1].id })]);
    expect(w.items.map(i => [i.cantidad, i.precioUnitario])).toEqual([[3, 14000], [2, 20000]]);
    expect(w.total).toBe(3 * 14000 + 2 * 20000);
    expect(w.subtotal).toBe(w.total);
    const m = await pedirMesa([item({ cantidad: 5 })]);
    expect(m.total).toBe(70000);
  });

  it('valida la cantidad: entero de 1 a 50', async () => {
    for (const cantidad of [0, -1, 51, 1.5, '2', null, 'x']) {
      const r = await send(ana, 'post', '/api/pedidos', { destino: 'Mesa 2', items: [item({ cantidad })] });
      expect(r.status, String(cantidad)).toBe(400);
    }
    expect((await send(ana, 'post', '/api/pedidos', { destino: 'Mesa 2', items: [item({ cantidad: 50 })] }).expect(201)).body.pedido.total).toBe(700000);
  });

  it('cotiza con cantidad (incluida la promoción por monto, que rebaja por unidad)', async () => {
    const sin = (await send(ana, 'post', '/api/pedidos/cotizar', { items: [item({ cantidad: 4 })] }).expect(200)).body;
    expect(sin).toMatchObject({ subtotal: 56000, descuentoPromo: 0, total: 56000 });
    await send(admin, 'post', '/api/promociones', { nombre: 'Mil menos c/u', tipo: 'monto', alcance: 'plato', platoId: hamb().id, valor: 1000, inicio: dia(-1), fin: dia(1) }).expect(201);
    const con = (await send(await agente(app), 'post', '/api/pedidos/cotizar', { items: [item({ cantidad: 4 })] }).expect(200)).body;
    expect(con).toMatchObject({ subtotal: 56000, descuentoPromo: 4000, total: 52000 });
    const pct = await send(admin, 'post', '/api/promociones', { nombre: 'Diez %', tipo: 'porcentaje', alcance: 'categoria', categoria: hamb().categoria, valor: 50, inicio: dia(-1), fin: dia(1) }).expect(201);
    const mejor = (await send(ana, 'post', '/api/pedidos/cotizar', { items: [item({ cantidad: 4 })] }).expect(200)).body;
    expect(mejor).toMatchObject({ descuentoPromo: 28000, total: 28000, promocion: { id: pct.body.id } }); // 50 % de 56.000
  });

  it('descuenta el inventario por cantidad al preparar', async () => {
    await db('insumos').whereIn('nombre', ['Pan', 'Carne']).update({ stock: 1000 });
    const antes = { pan: await stock('Pan'), carne: await stock('Carne') };
    const p = await pedirMesa([item({ cantidad: 3 })]);
    await send(admin, 'patch', `/api/pedidos/${p.id}/estado`, { estado: 'preparando' }).expect(200);
    expect(await stock('Pan')).toBe(antes.pan - 3);
    expect(await stock('Carne')).toBeCloseTo(antes.carne - 360 / 453.59237, 2); // la carne se guarda en lb
  });

  it('las salsas y los extras también se multiplican en el inventario', async () => {
    const conSalsa = menu.find(p => p.salsas.length);
    const salsa = conSalsa.salsas[0];
    await db('insumos').where({ nombre: salsa }).update({ stock: 1000 });
    const consumo = async cantidad => {
      const antes = await stock(salsa);
      const p = await pedirMesa([{ platoId: conSalsa.id, varianteId: conSalsa.variantes[0].id, salsas: [salsa], cantidad }]);
      await send(admin, 'patch', `/api/pedidos/${p.id}/estado`, { estado: 'preparando' }).expect(200);
      return antes - await stock(salsa);
    };
    const uno = await consumo(1);
    expect(uno).toBeGreaterThan(0);
    expect(await consumo(4)).toBeCloseTo(uno * 4, 3);

    const conExtra = menu.find(p => p.extras.length);
    const extra = conExtra.extras[0];
    const total = (await send(ana, 'post', '/api/pedidos/cotizar', { items: [{ platoId: conExtra.id, varianteId: conExtra.variantes[0].id, extras: [extra.id], cantidad: 3 }] }).expect(200)).body.total;
    expect(total).toBe(3 * (conExtra.variantes[0].precio + extra.precio));
  });

  it('los puntos ganados salen del total con cantidad', async () => {
    await send(admin, 'put', '/api/config', { puntosActivos: true, puntosPorMil: 1, puntosCanje: 100, descuentoCanje: 1000 }).expect(200);
    const p = await pedirMesa([item({ cantidad: 3 })]);
    await send(ana, 'post', `/api/pedidos/${p.id}/pago`, { metodoPago: 'ef', celular: '3009998877' }).expect(200);
    const ped = (await db('pedidos').where({ id: p.id }).first());
    expect(ped.puntos_ganados).toBe(42); // 42.000 / 1.000
    await db('puntos_movimientos').where({ celular: '3009998877' }).del();
    await db('puntos_clientes').where({ celular: '3009998877' }).del();
  });

  it('un combo se pide con cantidad: precio, inventario y estadísticas por cantidad', async () => {
    await db('insumos').whereIn('nombre', ['Pan', 'Carne']).update({ stock: 1000 });
    const c = (await send(admin, 'post', '/api/combos', {
      nombre: 'Combo T7', precio: 20000, platos: [{ platoId: hamb().id, varianteId: sencilla().id, cantidad: 2 }],
    }).expect(201)).body;
    const panAntes = await stock('Pan');
    const antes = (await admin.get(`/api/promociones/estadisticas?desde=${hoy()}&hasta=${hoy()}`).expect(200)).body;
    const p = await pedirWeb([{ comboId: c.id, cantidad: 3 }]);
    expect(p.items[0]).toMatchObject({ comboId: c.id, cantidad: 3, precioUnitario: 20000 });
    expect(p.total).toBe(60000);
    await send(admin, 'patch', `/api/pedidos/${p.id}/estado`, { estado: 'preparando' }).expect(200);
    expect(await stock('Pan')).toBe(panAntes - 6); // 2 hamburguesas × 3 combos
    const e = (await admin.get(`/api/promociones/estadisticas?desde=${hoy()}&hasta=${hoy()}`).expect(200)).body;
    expect(e.combos.unidades - antes.combos.unidades).toBe(3);
    expect(e.combos.ingresos - antes.combos.ingresos).toBe(60000);
    expect(e.combos.porCombo.find(x => x.comboId === c.id)).toMatchObject({ unidades: 3, pedidos: 1, ingresos: 60000 });
    expect(e.combos.estrella).toMatchObject({ comboId: c.id, unidades: 3 });
  });

  it('un ítem de combo no acepta cantidad fuera de rango', async () => {
    const c = (await send(admin, 'post', '/api/combos', { nombre: 'Combo T7b', precio: 9000, platos: [{ platoId: hamb().id, varianteId: sencilla().id, cantidad: 1 }] }).expect(201)).body;
    await send(ana, 'post', '/api/pedidos', { destino: 'Mesa 2', items: [{ comboId: c.id, cantidad: 0 }] }).expect(400);
    await send(ana, 'post', '/api/pedidos', { destino: 'Mesa 2', items: [{ comboId: c.id, cantidad: 51 }] }).expect(400);
  });

  it('al editar un pedido nuevo se recalcula con la cantidad', async () => {
    await db('insumos').whereIn('nombre', ['Pan', 'Carne']).update({ stock: 1000 });
    const p = await pedirMesa([item({ cantidad: 2 })]);
    expect(p.total).toBe(28000);
    const r = (await send(ana, 'put', `/api/pedidos/${p.id}`, { destino: 'Mesa 2', items: [item({ cantidad: 5 })] }).expect(200)).body;
    expect(r.items[0].cantidad).toBe(5);
    expect(r.total).toBe(70000);
    const panAntes = await stock('Pan');
    await send(admin, 'patch', `/api/pedidos/${p.id}/estado`, { estado: 'preparando' }).expect(200);
    expect(await stock('Pan')).toBe(panAntes - 5);
  });

  it('el cliente edita su pedido con cantidad (token de la tirilla)', async () => {
    const a = await agente(app);
    const r = (await send(a, 'post', '/api/pedidos', web([item({ cantidad: 1 })])).expect(201)).body;
    const e = (await send(a, 'put', `/api/pedidos/${r.pedido.id}/cliente`, { ...web([item({ cantidad: 6 })]), token: r.token }).expect(200)).body;
    expect(e.items[0].cantidad).toBe(6);
    expect(e.total).toBe(84000);
  });

  it('los reportes de ventas cuentan unidades y suman precio × cantidad', async () => {
    await db('pedidos').del();
    await pedirMesa([item({ cantidad: 3 }), item({ cantidad: 2, varianteId: hamb().variantes[1].id })]);
    const rep = (await admin.get('/api/reportes/ventas').expect(200)).body;
    expect(rep.porPlato).toEqual([{ nombre: 'Hamburguesa', cantidad: 5, total: 3 * 14000 + 2 * 20000 }]);
    expect(rep.porTamano).toEqual(expect.arrayContaining([
      { nombre: 'Hamburguesa', variante: 'Sencilla', cantidad: 3, total: 42000 },
      { nombre: 'Hamburguesa', variante: 'Doble carne', cantidad: 2, total: 40000 },
    ]));
    expect(rep.total).toBe(82000);
  });
});
