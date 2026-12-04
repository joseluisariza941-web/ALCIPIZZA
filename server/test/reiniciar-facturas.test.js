import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { abrirLocal, agente, db, entrarComo, instantanea, send, testApp } from './helpers.js';

const app = testApp();
let restaurar, admin, ana, menu, pagado;
const hamb = () => menu.find(p => p.nombre === 'Hamburguesa');
const item = () => ({ platoId: hamb().id, varianteId: hamb().variantes[0].id });
const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });

beforeAll(async () => {
  restaurar = await instantanea();
  await abrirLocal();
  menu = (await request(app).get('/api/menu')).body;
  admin = await entrarComo(app, 'admin');
  ana = await entrarComo(app, 'ana');
});
afterAll(async () => { await restaurar(); await db.destroy(); });

describe('Reiniciar reportes: borra de verdad y todo queda en cero', () => {
  it('exige cocina; después todos los indicadores quedan en cero', async () => {
    const c = await agente(app);
    const web = (await send(c, 'post', '/api/pedidos', { destino: 'Recoger en local', cliente: 'Luz', telefono: '3001234567', metodoPago: 'nq', items: [item()] }).expect(201)).body.pedido;
    pagado = (await send(ana, 'post', '/api/pedidos', { destino: 'Mesa 3', items: [item()] }).expect(201)).body.pedido;
    for (const p of [pagado, web]) {
      await send(admin, 'patch', `/api/pedidos/${p.id}/estado`, { estado: 'entregado' }).expect(200);
      await send(ana, 'post', `/api/pedidos/${p.id}/pago`, { metodoPago: 'ef' }).expect(200);
    }
    const carne = await db('insumos').where({ nombre: 'Carne' }).first();
    await send(admin, 'post', '/api/compras', { insumoId: carne.id, cantidad: 1, unidad: 'lb', costo: 500 }).expect(201);
    const antes = (await admin.get('/api/reportes/ventas').expect(200)).body;
    expect(antes.total).toBeGreaterThan(0);
    expect(antes.porPlato.length).toBeGreaterThan(0);
    expect(antes.porMetodo.length).toBeGreaterThan(0);
    expect(Number(antes.compras)).toBeGreaterThan(0);

    await send(ana, 'post', '/api/admin/reiniciar-reportes', { confirmar: 'BORRAR' }).expect(403);
    await request(app).post('/api/admin/reiniciar-reportes').send({ confirmar: 'BORRAR' }).expect(403);
    await send(admin, 'post', '/api/admin/reiniciar-reportes', { confirmar: 'BORRAR' }).expect(200);

    const cero = (await admin.get('/api/reportes/ventas').expect(200)).body;
    expect(cero).toMatchObject({ total: 0, pedidos: 0, porPlato: [], porMetodo: [], porDia: [] });
    expect(Number(cero.compras)).toBe(0);
    const d = hoy();
    expect((await admin.get(`/api/pedidos?desde=${d}&hasta=${d}`).expect(200)).body.map(p => p.id)).not.toContain(pagado.id);
    expect((await admin.get('/api/compras').expect(200)).body).toEqual([]);

    // Borrado real: ni el pedido, ni sus ítems, ni las compras siguen en la base.
    expect(await db('pedidos').where({ id: pagado.id }).first()).toBeUndefined();
    expect((await db('pedido_items').where({ pedido_id: pagado.id }).count({ n: '*' }).first()).n).toBe(0);
    expect((await db('compras').count({ n: '*' }).first()).n).toBe(0);
  });
});

describe('Facturas: archivar todo', () => {
  it('exige cocina y la confirmación', async () => {
    await send(ana, 'post', '/api/admin/archivar-facturas', { confirmar: 'ARCHIVAR' }).expect(403);
    await request(app).post('/api/admin/archivar-facturas').send({ confirmar: 'ARCHIVAR' }).expect(403);
    await send(admin, 'post', '/api/admin/archivar-facturas', {}).expect(400);
    await send(admin, 'post', '/api/admin/archivar-facturas', { confirmar: 'archivar' }).expect(400);
    expect((await db('pedidos').whereNotNull('facturas_archivado_en').count({ n: '*' }).first()).n).toBe(0);
  });

  it('deja la lista vacía sin borrar ningún pedido ni tocar los reportes', async () => {
    const nuevo = (await send(ana, 'post', '/api/pedidos', { destino: 'Mesa 4', items: [item()] }).expect(201)).body.pedido;
    const total = (await db('pedidos').count({ n: '*' }).first()).n;
    const reportesAntes = (await admin.get('/api/reportes/ventas').expect(200)).body;

    const r = await send(admin, 'post', '/api/admin/archivar-facturas', { confirmar: 'ARCHIVAR' }).expect(200);
    expect(r.body).toMatchObject({ ok: true, facturas: total });

    expect((await admin.get('/api/facturas').expect(200)).body).toMatchObject({ total: 0, facturas: [] });
    expect((await db('pedidos').count({ n: '*' }).first()).n).toBe(total);
    expect(await db('pedidos').where({ id: nuevo.id }).first()).toBeTruthy();
    // Archivar facturas no toca los reportes
    expect((await admin.get('/api/reportes/ventas').expect(200)).body).toEqual(reportesAntes);
    // Un pedido nuevo vuelve a aparecer en la lista
    const otro = (await send(ana, 'post', '/api/pedidos', { destino: 'Mesa 5', items: [item()] }).expect(201)).body.pedido;
    expect((await admin.get('/api/facturas').expect(200)).body.facturas.map(f => f.id)).toEqual([otro.id]);
  });
});
