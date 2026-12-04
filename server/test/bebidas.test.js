import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { sembrarBebidas } from '../migrations/20261204020000_bebidas.js';
import { abrirLocal, agente, db, entrarComo, instantanea, send, testApp } from './helpers.js';

const app = testApp();
let restaurar, admin, ana, ordenBebidas;
const PNG = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(60)]).toString('base64');
const stock = async id => Number((await db('insumos').where({ id }).first()).stock);

beforeAll(async () => {
  restaurar = await instantanea();
  await abrirLocal();
  ordenBebidas = (await db('categorias').whereRaw("LOWER(nombre) = 'bebidas'").first()).orden;
  admin = await entrarComo(app, 'admin');
  ana = await entrarComo(app, 'ana');
});
afterAll(async () => {
  await restaurar();
  await db('categorias').whereRaw("LOWER(nombre) = 'bebidas'").update({ orden: ordenBebidas });
  await db('tipos_bebida').where('nombre', 'like', 'T6 %').del();
  await db.destroy();
});

const tipoPorNombre = async n => (await db('tipos_bebida').where({ nombre: n }).first());

describe('Bebidas · tipos de bebida (CRUD)', () => {
  it('la migración sembró los 7 tipos y la categoría Bebidas; sembrar de nuevo no duplica', async () => {
    const lista = (await admin.get('/api/tipos-bebida').expect(200)).body;
    for (const n of ['Quatro', 'Coca-Cola', 'Sprite', 'Pepsi', 'Jugos', 'Postobon', 'Aguas/Soda']) {
      expect(lista.find(t => t.nombre === n), n).toMatchObject({ activo: true, mediaUrl: null, mediaTipo: null, productos: 0, platos: 0 });
    }
    expect(await db('categorias').whereRaw("LOWER(nombre) = 'bebidas'").first()).toBeTruthy();
    const antes = await db('tipos_bebida').count({ n: '*' }).first();
    await sembrarBebidas(db);
    expect(await db('tipos_bebida').count({ n: '*' }).first()).toEqual(antes);
  });

  it('pide rol cocina', async () => {
    await ana.get('/api/tipos-bebida').expect(403);
    await send(ana, 'post', '/api/tipos-bebida', { nombre: 'T6 X' }).expect(403);
    await request(app).get('/api/tipos-bebida').expect(401);
  });

  it('crea, edita, valida nombre único y borra', async () => {
    const t = (await send(admin, 'post', '/api/tipos-bebida', { nombre: 'T6 Malta', media: PNG }).expect(201)).body;
    expect(t).toMatchObject({ nombre: 'T6 Malta', activo: true, mediaTipo: 'imagen', productos: 0, platos: 0 });
    expect(t.mediaUrl).toMatch(/^\/api\/public\/medios\/tipo-bebida\/\d+\?v=\d+$/);
    await send(admin, 'post', '/api/tipos-bebida', { nombre: 'T6 Malta' }).expect(409);
    await send(admin, 'post', '/api/tipos-bebida', { nombre: '  ' }).expect(400);
    await send(admin, 'post', '/api/tipos-bebida', { nombre: 'T6 Malo', media: 'data:text/html;base64,AAAA' }).expect(400);
    const e = (await send(admin, 'put', `/api/tipos-bebida/${t.id}`, { nombre: 'T6 Malta Leona', activo: false }).expect(200)).body;
    expect(e).toMatchObject({ nombre: 'T6 Malta Leona', activo: false, mediaTipo: 'imagen' }); // la media se conserva si no se envía
    expect(e.mediaUrl).toBe(t.mediaUrl); // la versión sube solo al cambiar la media
    const sinMedia = (await send(admin, 'put', `/api/tipos-bebida/${t.id}`, { media: null }).expect(200)).body;
    expect(sinMedia).toMatchObject({ mediaUrl: null, mediaTipo: null });
    await send(admin, 'put', '/api/tipos-bebida/999999', { nombre: 'zz' }).expect(404);
    await send(admin, 'delete', `/api/tipos-bebida/${t.id}`).expect(200, { ok: true });
    expect(await db('tipos_bebida').where({ id: t.id }).first()).toBeUndefined(); // borrado real
    await send(admin, 'delete', `/api/tipos-bebida/${t.id}`).expect(404);
  });

  it('sirve la media del tipo por ruta pública corta', async () => {
    const t = (await send(admin, 'post', '/api/tipos-bebida', { nombre: 'T6 Con foto', media: PNG }).expect(201)).body;
    const r = await request(app).get(t.mediaUrl).expect(200);
    expect(r.headers['content-type']).toMatch(/image\/png/);
    await request(app).get('/api/public/medios/tipo-bebida/999999').expect(404);
  });

  it('reordena los tipos', async () => {
    const a = (await send(admin, 'post', '/api/tipos-bebida', { nombre: 'T6 Orden A' }).expect(201)).body;
    const b = (await send(admin, 'post', '/api/tipos-bebida', { nombre: 'T6 Orden B' }).expect(201)).body;
    const lista = (await admin.get('/api/tipos-bebida').expect(200)).body;
    const ids = lista.map(t => t.id);
    const nuevo = [b.id, a.id, ...ids.filter(i => i !== a.id && i !== b.id)];
    const r = (await send(admin, 'put', '/api/tipos-bebida/orden', { ids: nuevo }).expect(200)).body;
    expect(r.map(t => t.id)).toEqual(nuevo);
    expect((await admin.get('/api/tipos-bebida').expect(200)).body.map(t => t.id)).toEqual(nuevo);
    await send(admin, 'put', '/api/tipos-bebida/orden', { ids: [b.id] }).expect(400); // debe traer todos
    await send(admin, 'put', '/api/tipos-bebida/orden', { ids: [...nuevo, 999999] }).expect(400);
  });
});

describe('Bebidas · inventario', () => {
  it('el insumo de tipo bebida exige tipo y tamaño y fija la unidad en und', async () => {
    const quatro = await tipoPorNombre('Quatro');
    await send(admin, 'post', '/api/insumos', { nombre: 'T6 Quatro sin tipo', tipo: 'bebida', tamano: '400 ml' }).expect(400);
    const sinT = await send(admin, 'post', '/api/insumos', { nombre: 'T6 Quatro sin tamaño', tipo: 'bebida', tipoBebidaId: quatro.id, unidad: 'und' }).expect(400);
    expect(sinT.body.error).toMatch(/tamaño/i);
    await send(admin, 'post', '/api/insumos', { nombre: 'T6 Quatro raro', tipo: 'bebida', tipoBebidaId: 999999, tamano: '1 L', unidad: 'und' }).expect(400);
    const ok = (await send(admin, 'post', '/api/insumos', { nombre: 'T6 Quatro 400 ml', tipo: 'bebida', tipoBebidaId: quatro.id, tamano: '400 ml', unidad: 'kg', stock: 5 }).expect(201)).body;
    expect(ok).toMatchObject({ tipo: 'bebida', unidad: 'und', tipoBebidaId: quatro.id, tipoBebida: 'Quatro', tamano: '400 ml', stock: 5, invertido: 0 });
    // un insumo normal no guarda tipo ni tamaño
    const n = (await send(admin, 'post', '/api/insumos', { nombre: 'T6 Harina', unidad: 'kg', tipoBebidaId: quatro.id, tamano: 'x' }).expect(201)).body;
    expect(n).toMatchObject({ tipo: 'insumo', tipoBebidaId: null, tipoBebida: null, tamano: null });
    const ed = (await send(admin, 'put', `/api/insumos/${ok.id}`, { tamano: '410 ml' }).expect(200)).body;
    expect(ed).toMatchObject({ tipo: 'bebida', tamano: '410 ml', tipoBebidaId: quatro.id });
  });

  it('la compra crea la bebida al guardar y suma stock y costo invertido', async () => {
    const coca = await tipoPorNombre('Coca-Cola');
    const c = (await send(admin, 'post', '/api/compras', {
      nuevoInsumo: { nombre: 'T6 Coca 237 ml', tipo: 'bebida', tipoBebidaId: coca.id, tamano: '237 ml' }, cantidad: 24, unidad: 'und', costo: 36000,
    }).expect(201)).body;
    expect(c).toMatchObject({ cantidad: 24, unidad: 'und', costo: 36000 });
    const ins = await db('insumos').where({ id: c.insumo.id }).first();
    expect(ins).toMatchObject({ tipo: 'bebida', unidad: 'und', tipo_bebida_id: coca.id, tamano: '237 ml' });
    expect(await stock(ins.id)).toBe(24);
    // bebida nueva sin tipo o sin tamaño: 400
    await send(admin, 'post', '/api/compras', { nuevoInsumo: { nombre: 'T6 Coca rara', tipo: 'bebida', tamano: '1 L' }, cantidad: 1, unidad: 'und', costo: 1 }).expect(400);
    await send(admin, 'post', '/api/compras', { nuevoInsumo: { nombre: 'T6 Coca rara', tipo: 'bebida', tipoBebidaId: coca.id }, cantidad: 1, unidad: 'und', costo: 1 }).expect(400);
    // una segunda compra del mismo producto
    await send(admin, 'post', '/api/compras', { insumoId: ins.id, cantidad: 12, unidad: 'und', costo: 20000 }).expect(201);
    expect(await stock(ins.id)).toBe(36);
    const lista = (await admin.get('/api/insumos').expect(200)).body;
    expect(lista.find(i => i.id === ins.id)).toMatchObject({ invertido: 56000, tamano: '237 ml', tipoBebida: 'Coca-Cola' });
  });
});

describe('Inventario · totales de costo invertido (A4)', () => {
  it('devuelve el invertido por producto y los totales por categoría y general', async () => {
    await db('compras').del();
    const nuevo = (n, tipo) => ({ nombre: n, tipo });
    const sprite = await tipoPorNombre('Sprite');
    const i1 = (await send(admin, 'post', '/api/compras', { nuevoInsumo: nuevo('T6 Tot Harina', 'insumo'), cantidad: 1, unidad: 'kg', costo: 10000 }).expect(201)).body;
    await send(admin, 'post', '/api/compras', { insumoId: i1.insumo.id, cantidad: 1, unidad: 'kg', costo: 5000 }).expect(201);
    await send(admin, 'post', '/api/compras', { nuevoInsumo: nuevo('T6 Tot Salsa', 'salsa'), cantidad: 1, unidad: 'kg', costo: 7000 }).expect(201);
    await send(admin, 'post', '/api/compras', { nuevoInsumo: { nombre: 'T6 Tot Sprite', tipo: 'bebida', tipoBebidaId: sprite.id, tamano: '1.5 L' }, cantidad: 6, unidad: 'und', costo: 18000 }).expect(201);
    const c4 = (await send(admin, 'post', '/api/compras', { insumoId: i1.insumo.id, cantidad: 1, unidad: 'kg', costo: 1000 }).expect(201)).body;
    await send(admin, 'delete', `/api/compras/${c4.id}`).expect(200); // una compra anulada no cuenta

    const lista = (await admin.get('/api/insumos').expect(200)).body;
    expect(lista.find(i => i.nombre === 'T6 Tot Harina').invertido).toBe(15000);
    expect(lista.find(i => i.nombre === 'T6 Tot Sprite').invertido).toBe(18000);
    expect(lista.find(i => i.nombre === 'Pan').invertido).toBe(0);

    const t = (await admin.get('/api/inventario/totales').expect(200)).body;
    expect(t).toEqual({ insumos: 15000, salsas: 7000, bebidas: 18000, total: 40000 });
    await request(app).get('/api/inventario/totales').expect(401);
    await ana.get('/api/inventario/totales').expect(403);
  });
});

describe('Bebidas a la venta', () => {
  let tipo, ins237, ins15, plato;

  it('lista los productos de inventario de un tipo para proponer las variantes', async () => {
    tipo = await tipoPorNombre('Pepsi');
    ins237 = (await send(admin, 'post', '/api/insumos', { nombre: 'T6 Pepsi 237 ml', tipo: 'bebida', tipoBebidaId: tipo.id, tamano: '237 ml', unidad: 'und', stock: 10 }).expect(201)).body;
    ins15 = (await send(admin, 'post', '/api/insumos', { nombre: 'T6 Pepsi 1.5 L', tipo: 'bebida', tipoBebidaId: tipo.id, tamano: '1.5 L', unidad: 'und', stock: 4 }).expect(201)).body;
    const r = (await admin.get(`/api/tipos-bebida/${tipo.id}/productos`).expect(200)).body;
    expect(r.map(p => p.nombre)).toEqual(['T6 Pepsi 237 ml', 'T6 Pepsi 1.5 L']);
    expect(r[0]).toMatchObject({ insumoId: ins237.id, tamano: '237 ml', unidad: 'und', stock: 10, enVenta: null });
    await admin.get('/api/tipos-bebida/999999/productos').expect(404);
    await ana.get(`/api/tipos-bebida/${tipo.id}/productos`).expect(403);
  });

  const cuerpo = (extra = {}) => ({
    nombre: 'T6 Pepsi', categoria: 'Bebidas', activo: true, tipoBebidaId: tipo.id,
    variantes: [{ nombre: '237 ml', precio: 3000, insumoId: ins237.id }, { nombre: '1.5 L', precio: 7000, insumoId: ins15.id }],
    ingredientes: [], salsas: [], extras: [], ...extra,
  });

  it('valida el plato de bebida: categoría Bebidas, tipo y variantes ligadas a un insumo del mismo tipo', async () => {
    await send(admin, 'post', '/api/admin/platos', cuerpo({ categoria: 'Pizzas' })).expect(400);
    await send(admin, 'post', '/api/admin/platos', cuerpo({ tipoBebidaId: 999999 })).expect(400);
    const quatro = await tipoPorNombre('Quatro');
    await send(admin, 'post', '/api/admin/platos', cuerpo({ tipoBebidaId: quatro.id })).expect(400); // los insumos son de Pepsi
    const sin = cuerpo();
    sin.variantes[0] = { nombre: '237 ml', precio: 3000 };
    await send(admin, 'post', '/api/admin/platos', sin).expect(400); // falta ligar el tamaño a un insumo
    const comun = (await db('insumos').where({ nombre: 'Pan' }).first());
    const raro = cuerpo();
    raro.variantes[0].insumoId = comun.id;
    await send(admin, 'post', '/api/admin/platos', raro).expect(400); // no es una bebida
    const noBebida = { nombre: 'T6 Plato normal', categoria: 'Hamburguesas', activo: false, variantes: [{ nombre: 'U', precio: 1, insumoId: ins237.id }], ingredientes: [], salsas: [], extras: [] };
    await send(admin, 'post', '/api/admin/platos', noBebida).expect(400); // insumoId en variante solo para bebidas
  });

  it('crea la bebida y la lista; solo una ficha por tipo', async () => {
    plato = (await send(admin, 'post', '/api/admin/platos', cuerpo()).expect(201)).body;
    expect(plato).toMatchObject({ categoria: 'Bebidas', tipoBebidaId: tipo.id });
    expect(plato.variantes.map(v => [v.nombre, v.precio, v.insumoId])).toEqual([['237 ml', 3000, ins237.id], ['1.5 L', 7000, ins15.id]]);
    await send(admin, 'post', '/api/admin/platos', cuerpo({ nombre: 'T6 Pepsi otra' })).expect(409);
    const prod = (await admin.get(`/api/tipos-bebida/${tipo.id}/productos`).expect(200)).body;
    expect(prod[0].enVenta).toEqual({ platoId: plato.id, varianteId: plato.variantes[0].id, precio: 3000 });
    const t = (await admin.get('/api/tipos-bebida').expect(200)).body.find(x => x.id === tipo.id);
    expect(t).toMatchObject({ productos: 2, platos: 1 });
  });

  it('el menú público agrupa por tipo con la media del tipo y deja Bebidas de última', async () => {
    await send(admin, 'put', `/api/tipos-bebida/${tipo.id}`, { media: PNG }).expect(200);
    const menu = (await request(app).get('/api/menu').expect(200)).body;
    const p = menu.find(x => x.id === plato.id);
    expect(p.tipoBebida).toMatchObject({ id: tipo.id, nombre: 'Pepsi', mediaTipo: 'imagen' });
    expect(p.tipoBebida.mediaUrl).toMatch(/^\/api\/public\/medios\/tipo-bebida\//);
    expect(p.variantes.map(v => [v.nombre, v.precio])).toEqual([['237 ml', 3000], ['1.5 L', 7000]]);
    expect(menu.find(x => x.nombre === 'Pizza').tipoBebida).toBeNull();
    const cats = [...new Set(menu.map(x => x.categoria))];
    expect(cats[cats.length - 1]).toBe('Bebidas');
    // aunque la categoría tenga un orden menor que las demás
    await db('categorias').whereRaw("LOWER(nombre) = 'bebidas'").update({ orden: -5 });
    const cats2 = [...new Set((await request(app).get('/api/menu').expect(200)).body.map(x => x.categoria))];
    expect(cats2[cats2.length - 1]).toBe('Bebidas');
    const pub = (await request(app).get('/api/public/tipos-bebida').expect(200)).body;
    expect(pub.find(t => t.id === tipo.id)).toMatchObject({ nombre: 'Pepsi', mediaTipo: 'imagen' });
    expect(pub.find(t => t.nombre === 'Sprite')).toBeUndefined(); // sin platos activos no sale
  });

  it('al vender descuenta 1 und del insumo ligado a la variante (por cantidad)', async () => {
    const menu = (await request(app).get('/api/menu')).body.find(x => x.id === plato.id);
    const grande = menu.variantes.find(v => v.nombre === '1.5 L');
    const ped = (await send(ana, 'post', '/api/pedidos', { destino: 'Mesa 1', items: [{ platoId: plato.id, varianteId: grande.id, cantidad: 3 }] }).expect(201)).body.pedido;
    expect(ped.total).toBe(21000);
    await send(admin, 'patch', `/api/pedidos/${ped.id}/estado`, { estado: 'preparando' }).expect(200);
    expect(await stock(ins15.id)).toBe(1);
    expect(await stock(ins237.id)).toBe(10);
    // cancelar repone
    await send(admin, 'patch', `/api/pedidos/${ped.id}/estado`, { estado: 'cancelado' }).expect(200);
    await send(admin, 'put', `/api/tipos-bebida/${tipo.id}`, { media: null }).expect(200);
  });

  it('no deja borrar un tipo en uso (409 con mensaje claro) ni apagarlo de la lista de uso', async () => {
    const r = await send(admin, 'delete', `/api/tipos-bebida/${tipo.id}`).expect(409);
    expect(r.body).toMatchObject({ code: 'EN_USO' });
    expect(r.body.error).toMatch(/Pepsi/);
    expect(r.body.error).toMatch(/producto|ficha|bebida/i);
    // un tipo con solo productos tampoco
    const sprite = await tipoPorNombre('Sprite');
    const i = (await send(admin, 'post', '/api/insumos', { nombre: 'T6 Sprite 400', tipo: 'bebida', tipoBebidaId: sprite.id, tamano: '400 ml' }).expect(201)).body;
    await send(admin, 'delete', `/api/tipos-bebida/${sprite.id}`).expect(409);
    await db('insumos').where({ id: i.id }).del();
  });
});

describe('Bebidas · cliente web', () => {
  it('un pedido web con cantidad cobra y descuenta por cantidad', async () => {
    const tipo = await tipoPorNombre('Jugos');
    const ins = (await send(admin, 'post', '/api/insumos', { nombre: 'T6 Jugo 300 ml', tipo: 'bebida', tipoBebidaId: tipo.id, tamano: '300 ml', stock: 10 }).expect(201)).body;
    const p = (await send(admin, 'post', '/api/admin/platos', {
      nombre: 'T6 Jugo', categoria: 'Bebidas', activo: true, tipoBebidaId: tipo.id,
      variantes: [{ nombre: '300 ml', precio: 4000, insumoId: ins.id }], ingredientes: [], salsas: [], extras: [],
    }).expect(201)).body;
    const web = { destino: 'Recoger en local', cliente: 'Eva', telefono: '3001234567', metodoPago: 'nq', items: [{ platoId: p.id, varianteId: p.variantes[0].id, cantidad: 2 }] };
    const ped = (await send(await agente(app), 'post', '/api/pedidos', web).expect(201)).body.pedido;
    expect(ped.total).toBe(8000);
    await send(admin, 'patch', `/api/pedidos/${ped.id}/estado`, { estado: 'preparando' }).expect(200);
    expect(await stock(ins.id)).toBe(8);
  });
});
