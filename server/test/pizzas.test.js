import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { sembrarPizzas } from '../migrations/20261129060000_pizzas_tipos_tamanos.js';
import { abrirLocal, agente, db, entrarComo, instantanea, send, testApp } from './helpers.js';

const app = testApp();
let restaurar, admin;
const TIPOS = ['Hawaiana', 'Pollo Champiñones', 'Carnes', 'Mexicana', 'Napolitana', 'Veleña', 'Peperoni'];
const stock = async n => Number((await db('insumos').where({ nombre: n }).first()).stock);

beforeAll(async () => {
  restaurar = await instantanea();
  await abrirLocal();
  admin = await entrarComo(app, 'admin');
});
afterAll(async () => {
  await restaurar();
  await db.destroy();
});

describe('Pizzas: categoría → tipo → tamaño', () => {
  it('la migración sembró los 7 tipos inactivos, con 3 tamaños y precio 0, sin tocar la pizza existente', async () => {
    const todos = (await admin.get('/api/admin/platos').expect(200)).body;
    for (const t of TIPOS) {
      const p = todos.find(x => x.nombre === `Pizza ${t}`);
      expect(p, t).toMatchObject({ categoria: 'Pizzas', activo: false, ingredientes: [] });
      expect(p.variantes.map(v => [v.nombre, v.precio, v.multiplicador])).toEqual([['Personal', 0, 0.5], ['Mediana', 0, 1], ['Familiar', 0, 1.5]]);
    }
    expect(todos.find(x => x.nombre === 'Pizza').activo).toBe(true);
    const menu = (await request(app).get('/api/menu')).body;
    expect(menu.some(p => p.nombre.startsWith('Pizza '))).toBe(false); // inactivas: no salen al público
  });

  it('sembrar de nuevo no duplica ni cambia lo que la cocina ya completó', async () => {
    const antes = await db('platos').where('nombre', 'like', 'Pizza %').count({ n: '*' }).first();
    const variantes = await db('plato_variantes').count({ n: '*' }).first();
    await sembrarPizzas(db);
    expect(await db('platos').where('nombre', 'like', 'Pizza %').count({ n: '*' }).first()).toEqual(antes);
    expect(await db('plato_variantes').count({ n: '*' }).first()).toEqual(variantes);
  });

  it('no deja activar un tipo con un tamaño sin precio', async () => {
    const p = (await admin.get('/api/admin/platos').expect(200)).body.find(x => x.nombre === 'Pizza Hawaiana');
    const cuerpo = { nombre: p.nombre, emoji: p.emoji, categoria: 'Pizzas', orden: p.orden, variantes: p.variantes, ingredientes: [], salsas: [], extras: [] };
    const r = await send(admin, 'put', `/api/admin/platos/${p.id}`, { ...cuerpo, activo: true }).expect(400);
    expect(r.body.error).toMatch(/precio del tamaño Personal/);
  });

  it('con precios activa el tipo, cobra el tamaño elegido y descuenta sus ingredientes por tamaño', async () => {
    const insumo = await db('insumos').where({ nombre: 'Masa pizza' }).first();
    const p = (await admin.get('/api/admin/platos').expect(200)).body.find(x => x.nombre === 'Pizza Carnes');
    const variantes = p.variantes.map((v, i) => ({ ...v, precio: [15000, 30000, 45000][i] }));
    await send(admin, 'put', `/api/admin/platos/${p.id}`, {
      nombre: p.nombre, emoji: p.emoji, categoria: 'Pizzas', activo: true, orden: p.orden, variantes, salsas: [], extras: [],
      ingredientes: [{ insumoId: insumo.id, cantidad: 100, unidad: insumo.unidad }],
    }).expect(200);

    const menu = (await request(app).get('/api/menu')).body.find(x => x.nombre === 'Pizza Carnes');
    expect(menu.variantes.map(v => [v.nombre, v.precio])).toEqual([['Personal', 15000], ['Mediana', 30000], ['Familiar', 45000]]);

    await db('insumos').where({ id: insumo.id }).update({ stock: 1000 });
    const fam = menu.variantes.find(v => v.nombre === 'Familiar');
    const web = { destino: 'Recoger en local', cliente: 'Juan', telefono: '3001234567', metodoPago: 'nq', items: [{ platoId: menu.id, varianteId: fam.id, extras: [], salsas: [], sin: [], nota: '' }] };
    const ped = (await send(await agente(app), 'post', '/api/pedidos', web).expect(201)).body.pedido;
    expect(ped.items[0]).toMatchObject({ nombre: 'Pizza Carnes', variante: 'Familiar', precioUnitario: 45000 });
    expect(ped.total).toBe(45000);

    // al pasar a preparación se descuenta la receta escalada por el tamaño (Familiar = 1.5 × 100)
    await send(admin, 'patch', `/api/pedidos/${ped.id}/estado`, { estado: 'preparando' }).expect(200);
    expect(await stock('Masa pizza')).toBe(850);

    const rep = (await admin.get('/api/reportes/ventas').expect(200)).body;
    expect(rep.porTamano.find(x => x.nombre === 'Pizza Carnes' && x.variante === 'Familiar')).toEqual({ nombre: 'Pizza Carnes', variante: 'Familiar', cantidad: 1, total: 45000 });
  });

  it('un precio de tamaño se valida en el servidor (se ignora el que mande el cliente)', async () => {
    const menu = (await request(app).get('/api/menu')).body.find(x => x.nombre === 'Pizza Carnes');
    const web = { destino: 'Recoger en local', cliente: 'Juan', telefono: '3001234567', metodoPago: 'nq', items: [{ platoId: menu.id, varianteId: menu.variantes[0].id, precio: 1, extras: [], salsas: [], sin: [], nota: '' }] };
    const r = await send(await agente(app), 'post', '/api/pedidos', web).expect(201);
    expect(r.body.pedido.total).toBe(15000);
  });
});
