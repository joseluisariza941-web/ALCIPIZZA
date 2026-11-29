import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { abrirLocal, agente, db, entrarComo, instantanea, send, testApp } from './helpers.js';

const app = testApp();
let restaurar, admin, ana, menu;
const stock = async n => Number((await db('insumos').where({ nombre: n }).first()).stock);
const hamb = () => menu.find(p => p.nombre === 'Hamburguesa');
const otro = () => menu.find(p => p.id !== hamb().id && p.variantes.length);
const dia = (delta = 0) => new Date(Date.now() - 5 * 3600e3 + delta * 86400e3).toISOString().slice(0, 10);

// Archivos mínimos pero con la firma real de cada formato.
const url = (mime, bytes) => `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`;
const PNG = url('image/png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const GIF = url('image/gif', Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1'));
const MP4 = url('video/mp4', Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypmp42'), Buffer.alloc(40, 7)]));
const WEBM = url('video/webm', [0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);

const cuerpo = (o = {}) => ({
  nombre: 'Combo Dúo', descripcion: 'Dos hamburguesas y un plato más', precio: 30000,
  platos: [{ platoId: hamb().id, varianteId: hamb().variantes[0].id, cantidad: 2 }, { platoId: otro().id, varianteId: otro().variantes[0].id, cantidad: 1 }],
  ...o,
});
const crear = async o => (await send(admin, 'post', '/api/combos', cuerpo(o)).expect(201)).body;
const web = (items, o = {}) => ({ destino: 'Recoger en local', cliente: 'Juan', telefono: '3001234567', metodoPago: 'nq', items, ...o });
const pedir = async (items, o) => (await send(await agente(app), 'post', '/api/pedidos', web(items, o)).expect(201)).body.pedido;
const cfg = o => send(admin, 'put', '/api/config', o).expect(200);

beforeAll(async () => {
  restaurar = await instantanea();
  await abrirLocal();
  menu = (await request(app).get('/api/menu')).body;
  admin = await entrarComo(app, 'admin');
  ana = await entrarComo(app, 'ana');
});
afterEach(async () => {
  await cfg({ promocionesActivas: true, combosActivos: true });
  await db('combos').del();
  await db('promociones').del();
});
afterAll(async () => { await restaurar(); await db('combos').del(); await db('promociones').del(); await db.destroy(); });

describe('Combos · CRUD, archivo y validación', () => {
  it('crea, lista, edita, elimina (archiva) y restaura', async () => {
    const c = await crear();
    expect(c).toMatchObject({
      nombre: 'Combo Dúo', precio: 30000, activo: true, vigente: true, disponible: true, fechaLimite: null, mediaUrl: null, mediaTipo: null,
      componentes: [
        { platoId: hamb().id, varianteId: hamb().variantes[0].id, cantidad: 2, nombre: 'Hamburguesa' },
        { platoId: otro().id, cantidad: 1, nombre: otro().nombre },
      ],
    });
    expect(c.precioNormal).toBeGreaterThan(0);
    expect((await admin.get('/api/combos').expect(200)).body.map(x => x.id)).toContain(c.id);
    const ed = await send(admin, 'put', `/api/combos/${c.id}`, { precio: 25000, activo: false, fechaLimite: dia(5) }).expect(200);
    expect(ed.body).toMatchObject({ precio: 25000, activo: false, vigente: false, fechaLimite: dia(5), componentes: c.componentes });
    await send(admin, 'delete', `/api/combos/${c.id}`).expect(200, { ok: true });
    expect((await admin.get('/api/combos')).body.map(x => x.id)).not.toContain(c.id);
    expect((await admin.get('/api/combos?eliminados=1')).body.find(x => x.id === c.id).eliminadoEn).toEqual(expect.any(String));
    // los datos siguen en la base (archivar, no borrar)
    expect(await db('combos').where({ id: c.id }).first()).toBeTruthy();
    await send(admin, 'delete', `/api/combos/${c.id}`).expect(404);
    await send(admin, 'put', `/api/combos/${c.id}`, { precio: 1 }).expect(404);
    await send(admin, 'post', `/api/combos/${c.id}/restaurar`).expect(200);
    expect((await admin.get('/api/combos')).body.map(x => x.id)).toContain(c.id);
    await send(admin, 'post', `/api/combos/${c.id}/restaurar`).expect(404);
  });

  it('cambiar los platos reemplaza los componentes', async () => {
    const c = await crear();
    const ed = await send(admin, 'put', `/api/combos/${c.id}`, { platos: [{ platoId: hamb().id, varianteId: hamb().variantes[0].id, cantidad: 3 }] }).expect(200);
    expect(ed.body.componentes).toHaveLength(1);
    expect(ed.body.componentes[0].cantidad).toBe(3);
  });

  it('valida los datos y exige rol cocina', async () => {
    const h = { platoId: hamb().id, varianteId: hamb().variantes[0].id };
    const malos = [
      { nombre: '' }, { nombre: 'x'.repeat(81) }, { precio: 0 }, { precio: -1 }, { precio: 'caro' }, { platos: [] }, { platos: undefined },
      { platos: [{ ...h, cantidad: 0 }] }, { platos: [{ ...h, cantidad: 21 }] }, { platos: [{ platoId: 999999, varianteId: 1 }] },
      { platos: [{ platoId: hamb().id, varianteId: 999999 }] }, { fechaLimite: 'pronto' }, { fechaLimite: '2026-13-40' }, { activo: 'si' },
      { descripcion: 'x'.repeat(301) },
    ];
    for (const m of malos) {
      const r = await send(admin, 'post', '/api/combos', cuerpo(m));
      expect(r.status, JSON.stringify(m)).toBe(400);
    }
    await send(ana, 'post', '/api/combos', cuerpo()).expect(403);
    await ana.get('/api/combos').expect(403);
    await request(app).get('/api/combos').expect(401);
  });
});

describe('Combos · multimedia en la base', () => {
  it('acepta imagen, GIF y video, los guarda como data URL y los sirve del mismo origen', async () => {
    for (const [m, tipo, mime] of [[PNG, 'imagen', 'image/png'], [GIF, 'gif', 'image/gif'], [MP4, 'video', 'video/mp4'], [WEBM, 'video', 'video/webm']]) {
      const c = await crear({ media: m });
      expect(c.mediaTipo).toBe(tipo);
      expect(c.mediaUrl).toMatch(new RegExp(`^/api/public/medios/combo/${c.id}\\?v=\\d+$`));
      const fila = await db('combos').where({ id: c.id }).first();
      expect(fila.media_url).toBe(m); // vive en la base, no en disco
      const r = await request(app).get(c.mediaUrl).buffer(true).expect(200);
      expect(r.headers['content-type']).toContain(mime);
      expect(r.headers['cache-control']).toContain('max-age');
      expect(Number(r.headers['content-length'])).toBe(Buffer.from(m.split(',')[1], 'base64').length);
    }
  });

  it('sirve rangos (Safari los pide para el video) y ETag', async () => {
    const c = await crear({ media: MP4 });
    const total = Buffer.from(MP4.split(',')[1], 'base64').length;
    const r = await request(app).get(c.mediaUrl).set('Range', 'bytes=0-9').buffer(true).expect(206);
    expect(r.headers['content-range']).toBe(`bytes 0-9/${total}`);
    expect(r.body.length).toBe(10);
    await request(app).get(c.mediaUrl).set('Range', `bytes=${total + 5}-`).expect(416);
    const completo = await request(app).get(c.mediaUrl).expect(200);
    await request(app).get(c.mediaUrl).set('If-None-Match', completo.headers.etag).expect(304);
  });

  it('cambia y quita la multimedia (sube la versión) sin tocarla si no se envía', async () => {
    const c = await crear({ media: PNG });
    const v1 = Number(c.mediaUrl.split('v=')[1]);
    const sin = (await send(admin, 'put', `/api/combos/${c.id}`, { precio: 31000 }).expect(200)).body;
    expect(sin.mediaUrl).toBe(c.mediaUrl);
    const otra = (await send(admin, 'put', `/api/combos/${c.id}`, { media: GIF }).expect(200)).body;
    expect(otra.mediaTipo).toBe('gif');
    expect(Number(otra.mediaUrl.split('v=')[1])).toBeGreaterThan(v1);
    const quitada = (await send(admin, 'put', `/api/combos/${c.id}`, { media: null }).expect(200)).body;
    expect(quitada).toMatchObject({ mediaUrl: null, mediaTipo: null });
    await request(app).get(`/api/public/medios/combo/${c.id}`).expect(404);
  });

  it('rechaza formatos, firmas y tamaños no válidos con un mensaje claro', async () => {
    const malos = [
      'hola', url('application/pdf', [1, 2, 3]), url('image/png', Buffer.from('no es un png')), url('video/mp4', [1, 2, 3, 4, 5, 6, 7, 8]),
      'data:image/png;base64,@@@@', 'data:image/svg+xml;base64,PHN2Zy8+', 12,
    ];
    for (const m of malos) await send(admin, 'post', '/api/combos', cuerpo({ media: m })).expect(400);
    // 8,5 MB: pasa el límite de la solicitud pero no el de 8 MB del archivo
    const grande = url('image/png', Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(8.5 * 1024 * 1024)]));
    const r = await send(admin, 'post', '/api/combos', cuerpo({ media: grande })).expect(400);
    expect(r.body.error).toMatch(/8 MB/);
    expect(await db('combos').count({ n: 'id' }).first()).toMatchObject({ n: 0 });
  });

  it('una solicitud muy grande recibe un error claro (413)', async () => {
    const enorme = 'data:image/png;base64,' + 'A'.repeat(13 * 1024 * 1024);
    const r = await send(admin, 'post', '/api/combos', cuerpo({ media: enorme }));
    expect(r.status).toBe(413);
    expect(r.body.error).toMatch(/8 MB/);
  });
});

describe('Combos · pedirlos', () => {
  it('el cliente pide un combo: precio del servidor y componentes guardados en el pedido', async () => {
    const c = await crear({ precio: 28000 });
    const ped = await pedir([{ comboId: c.id, nota: 'sin prisa' }, { comboId: c.id }]);
    expect(ped.subtotal).toBe(56000);
    expect(ped.total).toBe(56000);
    expect(ped.items).toHaveLength(2);
    expect(ped.items[0]).toMatchObject({
      nombre: 'Combo Dúo', variante: 'Combo', precioUnitario: 28000, comboId: c.id, platoId: null, nota: 'sin prisa', extras: [], salsas: [], sin: [],
      componentes: [
        { platoId: hamb().id, nombre: 'Hamburguesa', cantidad: 2 },
        { platoId: otro().id, nombre: otro().nombre, cantidad: 1 },
      ],
    });
    // el pedido conserva lo que llevaba aunque el combo cambie después
    await send(admin, 'put', `/api/combos/${c.id}`, { precio: 1000, platos: [{ platoId: hamb().id, varianteId: hamb().variantes[0].id, cantidad: 1 }] }).expect(200);
    const visto = (await admin.get(`/api/pedidos/${ped.id}`).expect(200)).body;
    expect(visto.total).toBe(56000);
    expect(visto.items[0].componentes).toHaveLength(2);
    expect(visto.items[0].precioUnitario).toBe(28000);
  });

  it('un plato normal no trae claves de combo', async () => {
    const ped = await pedir([{ platoId: hamb().id, varianteId: hamb().variantes[0].id }]);
    expect(ped.items[0]).not.toHaveProperty('comboId');
    expect(ped.items[0]).not.toHaveProperty('componentes');
  });

  it('el precio lo pone el servidor: el cliente no puede mandar otro', async () => {
    const c = await crear({ precio: 28000 });
    const ped = await pedir([{ comboId: c.id, precio: 1, precioUnitario: 1, componentes: [] }]);
    expect(ped.total).toBe(28000);
    expect(ped.items[0].precioUnitario).toBe(28000);
  });

  it('cotiza, mezcla combos con platos y rechaza combos inexistentes, apagados o vencidos', async () => {
    const c = await crear({ precio: 28000 });
    const plato = { platoId: hamb().id, varianteId: hamb().variantes[0].id };
    const cot = await send(await agente(app), 'post', '/api/pedidos/cotizar', { items: [{ comboId: c.id }, plato] }).expect(200);
    expect(cot.body.subtotal).toBe(28000 + hamb().variantes[0].precio);
    const mal = async items => (await send(await agente(app), 'post', '/api/pedidos', web(items))).status;
    expect(await mal([{ comboId: 999999 }])).toBe(400);
    expect(await mal([{ comboId: 'x' }])).toBe(400);
    await send(admin, 'put', `/api/combos/${c.id}`, { activo: false }).expect(200);
    expect(await mal([{ comboId: c.id }])).toBe(400);
    await send(admin, 'put', `/api/combos/${c.id}`, { activo: true, fechaLimite: dia(-1) }).expect(200);
    expect(await mal([{ comboId: c.id }])).toBe(400);
    await send(admin, 'put', `/api/combos/${c.id}`, { fechaLimite: dia(0) }).expect(200); // el día límite todavía vale
    expect(await mal([{ comboId: c.id }])).toBe(201);
    await send(admin, 'put', `/api/combos/${c.id}`, { fechaLimite: null }).expect(200);
    await cfg({ combosActivos: false });
    expect(await mal([{ comboId: c.id }])).toBe(400);
    await cfg({ combosActivos: true, promocionesActivas: false });
    expect(await mal([{ comboId: c.id }])).toBe(400);
  });

  it('la mesera también lo pide y el pedido aparece para la cocina', async () => {
    const c = await crear();
    const r = await send(ana, 'post', '/api/pedidos', { destino: 'Barra', items: [{ comboId: c.id }] }).expect(201);
    expect(r.body.pedido.items[0]).toMatchObject({ comboId: c.id, nombre: 'Combo Dúo' });
    const lista = (await admin.get('/api/pedidos').expect(200)).body;
    expect(lista.find(p => p.id === r.body.pedido.id).items[0].componentes).toHaveLength(2);
  });

  it('descuenta el inventario como si fueran los platos sueltos', async () => {
    const c = await crear({ platos: [{ platoId: hamb().id, varianteId: hamb().variantes[0].id, cantidad: 2 }] });
    const nombres = ['Pan', 'Carne', 'Queso', 'Lechuga'];
    const leer = async () => Object.fromEntries(await Promise.all(nombres.map(async n => [n, await stock(n)])));
    const a0 = await leer();
    const p1 = await pedir([{ comboId: c.id }]);
    await send(admin, 'patch', `/api/pedidos/${p1.id}/estado`, { estado: 'preparando' }).expect(200);
    const a1 = await leer();
    const p2 = await pedir([{ platoId: hamb().id, varianteId: hamb().variantes[0].id }, { platoId: hamb().id, varianteId: hamb().variantes[0].id }]);
    await send(admin, 'patch', `/api/pedidos/${p2.id}/estado`, { estado: 'preparando' }).expect(200);
    const a2 = await leer();
    expect(a1.Pan).toBeLessThan(a0.Pan);
    for (const n of nombres) expect(a0[n] - a1[n], n).toBeCloseTo(a1[n] - a2[n], 3);
    // cancelar no devuelve ni vuelve a descontar (igual que con los platos sueltos)
    await send(admin, 'patch', `/api/pedidos/${p1.id}/estado`, { estado: 'cancelado' }).expect(200);
    expect((await leer()).Pan).toBeCloseTo(a2.Pan, 3);
  });

  it('el reporte de ventas cuenta el combo por nombre y el total cuadra', async () => {
    const c = await crear({ nombre: 'Combo Reporte', precio: 20000 });
    const antes = (await admin.get(`/api/reportes/ventas?desde=${dia()}&hasta=${dia()}`).expect(200)).body;
    await pedir([{ comboId: c.id }, { comboId: c.id }]);
    const r = (await admin.get(`/api/reportes/ventas?desde=${dia()}&hasta=${dia()}`).expect(200)).body;
    expect(r.total - antes.total).toBe(40000);
    expect(r.porPlato.find(x => x.nombre === 'Combo Reporte')).toEqual({ nombre: 'Combo Reporte', cantidad: 2, total: 40000 });
  });

  it('un combo con un plato que ya no existe queda no disponible y no se puede pedir', async () => {
    const c = await crear();
    await db('combo_platos').where({ combo_id: c.id }).update({ variante_id: 999999 });
    const v = (await admin.get('/api/combos').expect(200)).body.find(x => x.id === c.id);
    expect(v).toMatchObject({ disponible: false, vigente: false });
    expect((await send(await agente(app), 'post', '/api/pedidos', web([{ comboId: c.id }]))).status).toBe(400);
  });
});

describe('Combos · público y carrusel', () => {
  it('lista pública solo con los vigentes', async () => {
    const a = await crear({ nombre: 'Visible' });
    await crear({ nombre: 'Apagado', activo: false });
    await crear({ nombre: 'Vencido', fechaLimite: dia(-2) });
    const r = (await request(app).get('/api/public/combos').expect(200)).body;
    expect(r.map(x => x.nombre)).toEqual(['Visible']);
    expect(r[0].id).toBe(a.id);
  });

  it('el carrusel trae combos y promociones con multimedia, en orden estable', async () => {
    const c = await crear({ nombre: 'Combo Foto', media: PNG, fechaLimite: dia(3) });
    await crear({ nombre: 'Combo sin foto' });
    const p = (await send(admin, 'post', '/api/promociones', {
      nombre: 'Promo Video', tipo: 'porcentaje', alcance: 'plato', platoId: hamb().id, valor: 10, inicio: dia(-1), fin: dia(2), media: MP4,
    }).expect(201)).body;
    expect(p).toMatchObject({ mediaTipo: 'video', mediaUrl: expect.stringContaining(`/api/public/medios/promocion/${p.id}`) });
    const r = (await request(app).get('/api/public/carrusel').expect(200)).body;
    expect(r.activo).toBe(true);
    expect(r.items.map(x => [x.tipo, x.nombre])).toEqual([['combo', 'Combo Foto'], ['promocion', 'Promo Video']]);
    expect(r.items[0]).toMatchObject({ id: c.id, precio: 30000, mediaTipo: 'imagen', fechaLimite: dia(3) });
    expect(r.items[1]).toMatchObject({ id: p.id, platoId: hamb().id, fechaLimite: dia(2), etiqueta: '10% de descuento' });
    await request(app).get(r.items[1].mediaUrl).expect(200);
  });

  it('con Promociones apagado no devuelve nada ni deja pedir ni descontar', async () => {
    await crear({ media: PNG });
    await send(admin, 'post', '/api/promociones', {
      nombre: 'Promo', tipo: 'porcentaje', alcance: 'total', valor: 10, inicio: dia(-1), fin: dia(2), media: GIF,
    }).expect(201);
    await cfg({ promocionesActivas: false });
    expect((await request(app).get('/api/public/carrusel').expect(200)).body).toEqual({ activo: false, items: [] });
    expect((await request(app).get('/api/public/combos').expect(200)).body).toEqual([]);
    const ped = await pedir([{ platoId: hamb().id, varianteId: hamb().variantes[0].id }]);
    expect(ped.descuentoPromo).toBe(0);
    expect((await request(app).get('/api/public/config').expect(200)).body.promociones).toEqual([]);
  });

  it('con solo los combos apagados el carrusel sigue con las promociones', async () => {
    await crear({ media: PNG });
    await send(admin, 'post', '/api/promociones', {
      nombre: 'Promo', tipo: 'porcentaje', alcance: 'total', valor: 10, inicio: dia(-1), fin: dia(2), media: GIF,
    }).expect(201);
    await cfg({ combosActivos: false });
    const r = (await request(app).get('/api/public/carrusel').expect(200)).body;
    expect(r.items.map(x => x.tipo)).toEqual(['promocion']);
  });

  it('pasada la fecha límite el combo y la promoción salen solos (sin tareas programadas)', async () => {
    await crear({ nombre: 'Hoy', media: PNG, fechaLimite: dia(0) });
    const vencido = await crear({ nombre: 'Ayer', media: PNG, fechaLimite: dia(-1) });
    await send(admin, 'post', '/api/promociones', {
      nombre: 'Promo vencida', tipo: 'monto', alcance: 'total', valor: 500, inicio: dia(-5), fin: dia(-1), media: GIF,
    }).expect(201);
    const r = (await request(app).get('/api/public/carrusel').expect(200)).body;
    expect(r.items.map(x => x.nombre)).toEqual(['Hoy']);
    expect((await admin.get('/api/combos').expect(200)).body.find(x => x.id === vencido.id).vigente).toBe(false);
  });

  it('sin nada con multimedia el carrusel viene apagado', async () => {
    await crear();
    expect((await request(app).get('/api/public/carrusel').expect(200)).body).toEqual({ activo: false, items: [] });
  });

  it('los interruptores solo los cambia la cocina y se validan', async () => {
    await send(ana, 'put', '/api/config', { combosActivos: false }).expect(403);
    await send(admin, 'put', '/api/config', { combosActivos: 'no' }).expect(400);
    await send(admin, 'put', '/api/config', { promocionesActivas: 1 }).expect(400);
    const c = (await request(app).get('/api/public/config').expect(200)).body.config;
    expect(c.promocionesActivas).toBe(true);
  });
});

describe('Promociones · multimedia y estadísticas', () => {
  const promo = (o = {}) => send(admin, 'post', '/api/promociones', {
    nombre: 'Promo Est', tipo: 'monto', alcance: 'total', valor: 1000, inicio: dia(-1), fin: dia(1), ...o,
  }).expect(201).then(r => r.body);

  it('guarda y quita la multimedia de una promoción sin perderla al editar otros campos', async () => {
    const p = await promo({ media: GIF });
    expect(p.mediaTipo).toBe('gif');
    const ed = (await send(admin, 'put', `/api/promociones/${p.id}`, { valor: 2000 }).expect(200)).body;
    expect(ed.mediaUrl).toBe(p.mediaUrl);
    await send(admin, 'put', `/api/promociones/${p.id}`, { media: 'nada' }).expect(400);
    const sin = (await send(admin, 'put', `/api/promociones/${p.id}`, { media: null }).expect(200)).body;
    expect(sin.mediaUrl).toBeNull();
    const lista = (await admin.get('/api/promociones').expect(200)).body;
    expect(JSON.stringify(lista)).not.toContain('base64'); // la lista no arrastra los archivos
  });

  it('estadísticas: promociones y combos vendidos, ingresos, estrella y exige cocina', async () => {
    const pr = await promo({ nombre: 'Mil menos' });
    const c1 = await crear({ nombre: 'Combo Estrella', precio: 20000, media: PNG });
    const c2 = await crear({ nombre: 'Combo Raro', precio: 15000 });
    const hoy = dia();
    const antes = (await admin.get(`/api/promociones/estadisticas?desde=${hoy}&hasta=${hoy}`).expect(200)).body;
    await pedir([{ comboId: c1.id }, { comboId: c1.id }, { comboId: c2.id }]); // 55000 - 1000 de la promo
    const cancelado = await pedir([{ comboId: c1.id }]);
    await send(admin, 'patch', `/api/pedidos/${cancelado.id}/estado`, { estado: 'cancelado' }).expect(200);
    const e = (await admin.get(`/api/promociones/estadisticas?desde=${hoy}&hasta=${hoy}`).expect(200)).body;
    expect(e.combos.unidades - antes.combos.unidades).toBe(3);
    expect(e.combos.ingresos - antes.combos.ingresos).toBe(55000);
    expect(e.combos.estrella).toMatchObject({ comboId: c1.id, nombre: 'Combo Estrella', unidades: 2, ingresos: 40000, mediaTipo: 'imagen', mediaUrl: c1.mediaUrl });
    expect(e.combos.porCombo.map(x => x.nombre)).toEqual(['Combo Estrella', 'Combo Raro']);
    const mia = e.promociones.porPromocion.find(x => x.promocionId === pr.id);
    expect(mia).toMatchObject({ nombre: 'Mil menos', pedidos: 1, descuento: 1000, ingresos: 54000 });
    expect(e.promociones.pedidos - antes.promociones.pedidos).toBe(1);
    expect(e.promociones.descuentoTotal - antes.promociones.descuentoTotal).toBe(1000);
    expect(e.promociones.ticketPromedioConPromo).toBeGreaterThan(0);
    expect(e.combos.porcentajeVentas).toBeGreaterThan(0);
    await send(admin, 'delete', `/api/combos/${c1.id}`).expect(200);
    const tras = (await admin.get(`/api/promociones/estadisticas?desde=${hoy}&hasta=${hoy}`).expect(200)).body;
    expect(tras.combos.porCombo.find(x => x.comboId === c1.id)).toMatchObject({ eliminado: true, unidades: 2 }); // el historial no se pierde
    await ana.get('/api/promociones/estadisticas').expect(403);
    await request(app).get('/api/promociones/estadisticas').expect(401);
    await admin.get('/api/promociones/estadisticas?desde=ayer').expect(400);
  });
});
