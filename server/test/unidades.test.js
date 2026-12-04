import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db, entrarComo, instantanea, send, testApp } from './helpers.js';

const app = testApp();
let restaurar, admin, dev, ana;

beforeAll(async () => {
  restaurar = await instantanea();
  await db('suscripcion').where({ id: 1 }).update({ activa: true, hasta: '2099-12-31' });
  admin = await entrarComo(app, 'admin');
  dev = await entrarComo(app, 'dev');
  ana = await entrarComo(app, 'ana');
});
afterAll(async () => {
  await db('unidades_medida').del();
  await restaurar();
  await db.destroy();
});

const medida = (o = {}) => ({ codigo: 'cda', nombre: 'Cucharada', familia: 'volumen', factor: 15, ...o });

describe('Unidades de medida', () => {
  it('lista las básicas (und, g, kg, lb, L, ml) aunque no haya medidas propias', async () => {
    const r = await admin.get('/api/unidades').expect(200);
    expect(r.body.filter(u => u.base).map(u => u.codigo)).toEqual(['und', 'g', 'kg', 'lb', 'L', 'ml']);
    expect(r.body.find(u => u.codigo === 'L').nombre).toBe('Litros');
    expect(r.body.every(u => u.base)).toBe(true);
  });

  it('solo cocina crea; la mesera no entra', async () => {
    await ana.get('/api/unidades').expect(403);
    await send(ana, 'post', '/api/unidades', medida()).expect(403);
  });

  it('crea, valida y evita repetidos', async () => {
    const c = (await send(admin, 'post', '/api/unidades', medida()).expect(201)).body;
    expect(c).toMatchObject({ codigo: 'cda', nombre: 'Cucharada', familia: 'volumen', factor: 15, base: false });
    expect((await dev.get('/api/unidades').expect(200)).body.some(u => u.codigo === 'cda')).toBe(true);
    await send(admin, 'post', '/api/unidades', medida()).expect(409);
    await send(admin, 'post', '/api/unidades', medida({ codigo: 'kg' })).expect(409);
    await send(admin, 'post', '/api/unidades', medida({ codigo: 'KG' })).expect(409);
    await send(admin, 'post', '/api/unidades', medida({ codigo: 'abcdefghijk' })).expect(400);
    await send(admin, 'post', '/api/unidades', medida({ codigo: 'a b' })).expect(400);
    await send(admin, 'post', '/api/unidades', medida({ codigo: 'x1', factor: 0 })).expect(400);
    await send(admin, 'post', '/api/unidades', medida({ codigo: 'x1', factor: -3 })).expect(400);
    await send(admin, 'post', '/api/unidades', medida({ codigo: 'x1', nombre: '' })).expect(400);
    await send(admin, 'post', '/api/unidades', medida({ codigo: 'x1', familia: '' })).expect(400);
    await send(admin, 'post', '/api/unidades', { codigo: 'x1', nombre: 'X', familia: 'volumen', extra: 1 }).expect(400);
    // La familia propia es válida y se guarda en minúsculas.
    const p = (await send(admin, 'post', '/api/unidades', medida({ codigo: 'porc', nombre: 'Porción', familia: 'Porciones', factor: 1 })).expect(201)).body;
    expect(p.familia).toBe('porciones');
    await db('unidades_medida').where({ id: p.id }).del();
  });

  it('se usa en insumos, compras y platos con la conversión a la unidad del insumo', async () => {
    const ins = (await send(admin, 'post', '/api/insumos', { nombre: 'Aceite de prueba', tipo: 'insumo', unidad: 'ml', stock: 100, stockReferencia: 500, costo: 0 }).expect(201)).body;
    await send(admin, 'post', '/api/compras', { insumoId: ins.id, cantidad: 2, unidad: 'cda', costo: 1000 }).expect(201);
    expect(Number((await db('insumos').where({ id: ins.id }).first()).stock)).toBeCloseTo(130, 3); // 100 + 2 × 15 ml
    // También entre las medidas básicas.
    await send(admin, 'post', '/api/compras', { insumoId: ins.id, cantidad: 1, unidad: 'L', costo: 1000 }).expect(201);
    expect(Number((await db('insumos').where({ id: ins.id }).first()).stock)).toBeCloseTo(1130, 3);
    // Una unidad de otra familia (masa) no se puede mezclar con volumen.
    await send(admin, 'post', '/api/compras', { insumoId: ins.id, cantidad: 1, unidad: 'kg', costo: 1000 }).expect(400);
    // Un insumo puede medirse en la medida propia.
    const ins2 = (await send(admin, 'post', '/api/insumos', { nombre: 'Sirope de prueba', tipo: 'insumo', unidad: 'cda', stock: 4 }).expect(201)).body;
    expect(ins2.unidad).toBe('cda');
    // Una receta con la medida propia sobre un insumo de volumen.
    const plato = (await send(admin, 'post', '/api/admin/platos', {
      nombre: 'Plato con cucharadas', categoria: 'Prueba', activo: true,
      variantes: [{ nombre: 'Única', precio: 1000, multiplicador: 1 }],
      ingredientes: [{ insumoId: ins.id, cantidad: 3, unidad: 'cda' }],
    }).expect(201)).body;
    expect(plato.ingredientes[0]).toMatchObject({ cantidad: 3, unidad: 'cda', unidadInsumo: 'ml' });
    await send(admin, 'post', '/api/admin/platos', {
      nombre: 'Plato mal medido', categoria: 'Prueba', variantes: [{ nombre: 'Única', precio: 1 }],
      ingredientes: [{ insumoId: ins.id, cantidad: 3, unidad: 'inventada' }],
    }).expect(400);
    // Una medida inexistente se rechaza.
    await send(admin, 'post', '/api/insumos', { nombre: 'Raro de prueba', tipo: 'insumo', unidad: 'inventada' }).expect(400);
  });

  it('se borra de verdad solo si no está en uso', async () => {
    const c = await db('unidades_medida').where({ codigo: 'cda' }).first();
    await send(ana, 'delete', `/api/unidades/${c.id}`).expect(403);
    // En uso por un insumo: 409 y la medida sigue.
    const ins = await db('insumos').where({ nombre: 'Sirope de prueba' }).first();
    expect(ins.unidad).toBe('cda');
    const uso = await send(admin, 'delete', `/api/unidades/${c.id}`).expect(409);
    expect(uso.body.code).toBe('EN_USO');
    expect(await db('unidades_medida').where({ id: c.id }).first()).toBeTruthy();
    // Sin uso: se borra y el código queda libre.
    await db('compras').where({ unidad: 'cda' }).del();
    await db('plato_ingredientes').where({ unidad: 'cda' }).del();
    await db('insumos').where({ id: ins.id }).del();
    await send(admin, 'delete', `/api/unidades/${c.id}`).expect(200);
    expect(await db('unidades_medida').where({ id: c.id }).first()).toBeUndefined();
    expect((await admin.get('/api/unidades')).body.some(u => u.codigo === 'cda')).toBe(false);
    await send(admin, 'delete', `/api/unidades/${c.id}`).expect(404);
    await send(admin, 'delete', '/api/unidades/999999').expect(404);
    await send(admin, 'post', '/api/unidades', medida()).expect(201);
  });
});

describe('Foto, GIF o video del plato', () => {
  const plato = img => ({
    nombre: 'Con medio', emoji: '📷', categoria: 'Prueba', activo: true, imagenUrl: img,
    variantes: [{ nombre: 'Única', precio: 1000, multiplicador: 1 }],
  });
  const crear = async img => send(admin, 'post', '/api/admin/platos', plato(img));
  const MB = 1024 * 1024;
  // 8 MB reales en base64 caben en ~10,7 millones de caracteres.
  const b64 = bytes => 'A'.repeat(Math.ceil(bytes / 3) * 4);

  it('guarda, devuelve y edita un GIF y un video de ~6 MB', async () => {
    for (const mime of ['image/gif', 'video/mp4']) {
      const img = `data:${mime};base64,` + b64(6 * MB);
      const r = await crear(img);
      expect(r.status).toBe(201);
      expect((await admin.get('/api/admin/platos')).body.find(p => p.id === r.body.id).imagenUrl).toBe(`/api/public/medios/plato/${r.body.id}?v=1`);
      expect((await db('platos').where({ id: r.body.id }).first()).imagen_url).toBe(img);
      expect((await send(admin, 'put', `/api/admin/platos/${r.body.id}`, { ...plato(img), nombre: 'Editado' })).status).toBe(200);
    }
  }, 120000);

  it('acepta cada formato permitido', async () => {
    for (const mime of ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']) {
      expect((await crear(`data:${mime};base64,AAAA`)).status, mime).toBe(201);
    }
  });

  it('guarda un archivo justo en el máximo de 8 MB', async () => {
    const r = await crear('data:video/mp4;base64,' + b64(8 * MB));
    expect(r.status).toBe(201);
  }, 120000);

  it('rechaza con un mensaje claro lo que pasa de 8 MB', async () => {
    const r = await crear('data:video/mp4;base64,' + b64(8.4 * MB));
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toContain('máximo 8 MB');
    const enorme = await crear('data:video/mp4;base64,' + b64(10 * MB));
    expect(enorme.status).toBe(413);
    expect(JSON.stringify(enorme.body)).toContain('8 MB');
  }, 120000);

  it('rechaza formatos que no son imagen o video admitidos', async () => {
    for (const img of ['data:application/pdf;base64,AAAA', 'data:image/svg+xml;base64,AAAA', 'data:text/html;base64,AAAA', 'javascript:alert(1)']) {
      const r = await crear(img);
      expect(r.status, img).toBe(400);
    }
    expect(JSON.stringify((await crear('data:application/pdf;base64,AAAA')).body)).toContain('Formato no válido');
  });

  it('acepta quitar la imagen (vacío o nulo)', async () => {
    expect((await crear('')).status).toBe(201);
    expect((await crear(null)).status).toBe(201);
  });
});

describe('Suscripción: fecha de vencimiento', () => {
  it('acepta AAAA-MM-DD, ISO y se renueva; rechaza formatos no válidos', async () => {
    for (const [hasta, esperado] of [['2030-06-30', '2030-06-30'], ['2031-01-15T00:00:00.000Z', '2031-01-15'], ['2032-02-29', '2032-02-29']]) {
      const r = await send(dev, 'put', '/api/suscripcion', { hasta }).expect(200);
      expect(r.body.hasta).toBe(esperado);
      expect((await dev.get('/api/suscripcion').expect(200)).body.hasta).toBe(esperado);
    }
    for (const hasta of ['30/06/2030', '2030-13-01', '2031-02-30', 'mañana', '', '2030-6-3', 20300630]) {
      const r = await send(dev, 'put', '/api/suscripcion', { hasta });
      expect(r.status, String(hasta)).toBe(400);
    }
    await send(dev, 'put', '/api/suscripcion', { activa: true, hasta: '2099-12-31' }).expect(200);
    await send(admin, 'put', '/api/suscripcion', { hasta: '2030-06-30' }).expect(403);
  });
});
