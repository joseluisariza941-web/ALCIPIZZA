import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { abrirLocal, agente, db, entrar, entrarComo, instantanea, prepararUsuario, send, testApp } from './helpers.js';

// Borrado real (v5): los DELETE borran la fila. Ya no hay ?eliminados=, ?archivados= ni /restaurar.
const app = testApp();
let restaurar, admin, ana;
let menu;
const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
const dia = (delta = 0) => new Date(Date.now() - 5 * 3600e3 + delta * 86400e3).toISOString().slice(0, 10);
const item = () => ({ platoId: menu.find(p => p.nombre === 'Hamburguesa').id, varianteId: menu.find(p => p.nombre === 'Hamburguesa').variantes[0].id });
const web = (o = {}) => ({ destino: 'Recoger en local', cliente: 'Borrado', telefono: '3001234567', metodoPago: 'ef', items: [item()], ...o });
const mesa = (a = ana, o = {}) => send(a, 'post', '/api/pedidos', { destino: 'Mesa 3', items: [item()], ...o }).expect(201);
const crearPlato = async (nombre, o = {}) => (await send(admin, 'post', '/api/admin/platos', {
  nombre, categoria: 'Borrado', variantes: [{ nombre: 'U', precio: 1000 }], ...o,
}).expect(201)).body;
const crearInsumo = async (nombre, o = {}) => (await send(admin, 'post', '/api/insumos', { nombre, unidad: 'und', ...o }).expect(201)).body;
const crearExtra = async (nombre, o = {}) => (await send(admin, 'post', '/api/admin/extras', { nombre, precio: 100, ...o }).expect(201)).body;
const crearSurtidor = async nombre => (await send(admin, 'post', '/api/surtidores', { nombre }).expect(201)).body;
const crearPromo = async (o = {}) => (await send(admin, 'post', '/api/promociones', {
  nombre: 'Promo Borrado', tipo: 'porcentaje', alcance: 'total', valor: 10, inicio: dia(-1), fin: dia(1), ...o,
}).expect(201)).body;
const existe = async (tabla, donde) => !!(await db(tabla).where(donde).first());

beforeAll(async () => {
  restaurar = await instantanea();
  await abrirLocal();
  menu = (await request(app).get('/api/menu')).body;
  admin = await entrarComo(app, 'admin');
  ana = await entrarComo(app, 'ana');
});
afterAll(async () => { await restaurar(); await db.destroy(); });

describe('Borrado real · platos y extras', () => {
  it('eliminar un plato borra la fila y sus variantes, ingredientes y extras', async () => {
    const ins = await crearInsumo('B-InsPlato');
    const extra = await crearExtra('B-ExtraPlato');
    const plato = await crearPlato('B-Plato', { ingredientes: [{ insumoId: ins.id, cantidad: 1 }], extras: [extra.id] });
    const res = await send(admin, 'delete', `/api/admin/platos/${plato.id}`).expect(200);
    expect(res.body).toEqual({ ok: true });
    expect(await existe('platos', { id: plato.id })).toBe(false);
    expect(await db('plato_variantes').where({ plato_id: plato.id })).toEqual([]);
    expect(await db('plato_ingredientes').where({ plato_id: plato.id })).toEqual([]);
    expect(await db('plato_extras').where({ plato_id: plato.id })).toEqual([]);
    expect(await existe('extras', { id: extra.id })).toBe(true); // el extra sigue existiendo
    expect((await admin.get('/api/admin/platos')).body.map(p => p.id)).not.toContain(plato.id);
    expect((await request(app).get('/api/menu')).body.map(p => p.id)).not.toContain(plato.id);
    expect((await db('bitacora').orderBy('id', 'desc').first()).accion).toContain('Eliminó el plato B-Plato');
    await send(admin, 'delete', `/api/admin/platos/${plato.id}`).expect(404);
    await send(admin, 'put', `/api/admin/platos/${plato.id}`, { nombre: 'No editable', categoria: 'Borrado', variantes: [{ nombre: 'U', precio: 1 }] }).expect(404);
  });

  it('ya no existen ?eliminados=1 ni /restaurar', async () => {
    const plato = await crearPlato('B-SinRestaurar');
    await send(admin, 'delete', `/api/admin/platos/${plato.id}`).expect(200);
    const lista = (await admin.get('/api/admin/platos?eliminados=1').expect(200)).body;
    expect(lista.map(p => p.id)).not.toContain(plato.id); // el parámetro se ignora: nunca hay eliminados
    await send(admin, 'post', `/api/admin/platos/${plato.id}/restaurar`).expect(404);
    await send(admin, 'post', `/api/combos/1/restaurar`).expect(404);
    await send(admin, 'post', `/api/promociones/1/restaurar`).expect(404);
    await send(admin, 'post', `/api/insumos/1/restaurar`).expect(404);
    await send(admin, 'post', `/api/compras/1/restaurar`).expect(404);
    await send(admin, 'post', `/api/usuarios/1/restaurar`).expect(404);
  });

  it('los pedidos anteriores conservan nombre y precio del plato y del extra borrados', async () => {
    const extra = await crearExtra('B-Extra');
    const plato = await crearPlato('B-ConExtra', { extras: [extra.id] });
    const ped = (await mesa(ana, { items: [{ platoId: plato.id, varianteId: plato.variantes[0].id, extras: [extra.id] }] })).body.pedido;
    await send(admin, 'delete', `/api/admin/extras/${extra.id}`).expect(200);
    await send(admin, 'delete', `/api/admin/platos/${plato.id}`).expect(200);
    expect(await existe('extras', { id: extra.id })).toBe(false);
    const detalle = await admin.get(`/api/pedidos/${ped.id}`).expect(200);
    expect(detalle.body.items[0]).toMatchObject({ nombre: 'B-ConExtra', platoId: null, precioUnitario: 1100 });
    expect(detalle.body.items[0].extras[0]).toMatchObject({ nombre: 'B-Extra', precio: 100 });
  });

  it('el extra borrado no sale en listas ni se puede usar; su nombre queda libre', async () => {
    const extra = await crearExtra('B-ExtraLibre');
    await send(admin, 'delete', `/api/admin/extras/${extra.id}`).expect(200);
    expect((await admin.get('/api/admin/extras')).body.map(e => e.id)).not.toContain(extra.id);
    await send(admin, 'put', `/api/admin/extras/${extra.id}`, { precio: 1 }).expect(404);
    await send(ana, 'post', '/api/pedidos', { destino: 'Mesa 3', items: [{ ...item(), extras: [extra.id] }] }).expect(400);
    const otro = await crearExtra('B-ExtraLibre', { precio: 999 });
    expect(otro.id).not.toBe(extra.id); // fila nueva, no se "restaura"
    expect(otro.precio).toBe(999);
    await send(admin, 'post', '/api/admin/extras', { nombre: 'B-ExtraLibre', precio: 5 }).expect(409);
  });
});

describe('Borrado real · insumos y compras', () => {
  it('borrar un insumo borra también sus compras', async () => {
    const ins = await crearInsumo('B-InsumoCompras');
    const c = (await send(admin, 'post', '/api/compras', { insumoId: ins.id, cantidad: 2, unidad: 'und', costo: 100 }).expect(201)).body;
    const res = await send(admin, 'delete', `/api/insumos/${ins.id}`).expect(200);
    expect(res.body).toEqual({ ok: true });
    expect(await existe('insumos', { id: ins.id })).toBe(false);
    expect(await existe('compras', { id: c.id })).toBe(false);
    expect((await admin.get('/api/insumos')).body.map(i => i.id)).not.toContain(ins.id);
    expect((await db('bitacora').orderBy('id', 'desc').first()).accion).toContain('Eliminó el insumo B-InsumoCompras');
    await send(admin, 'post', '/api/compras', { insumoId: ins.id, cantidad: 1, unidad: 'und' }).expect(400);
    await send(admin, 'put', `/api/insumos/${ins.id}`, { stock: 9 }).expect(404);
    await send(admin, 'delete', `/api/insumos/${ins.id}`).expect(404);
  });

  it('sin ?forzar=1 bloquea con EN_USO y con forzar quita la receta y borra el insumo', async () => {
    const ins = await crearInsumo('B-InsumoReceta');
    const plato = await crearPlato('B-PlatoReceta', { ingredientes: [{ insumoId: ins.id, cantidad: 1 }] });
    const res = await send(admin, 'delete', `/api/insumos/${ins.id}`).expect(409);
    expect(res.body).toMatchObject({ code: 'EN_USO' });
    expect(res.body.detalles).toEqual([{ platoId: plato.id, plato: 'B-PlatoReceta' }]);
    expect(await existe('insumos', { id: ins.id })).toBe(true);
    await send(admin, 'delete', `/api/insumos/${ins.id}?forzar=1`).expect(200);
    expect(await db('plato_ingredientes').where({ insumo_id: ins.id })).toEqual([]);
    expect(await existe('insumos', { id: ins.id })).toBe(false);
    expect((await request(app).get('/api/menu')).body.find(p => p.id === plato.id).ingredientes).toEqual([]);
  });

  it('borrar una salsa la quita de los platos y un extra ligado al insumo queda sin insumo', async () => {
    const salsa = await crearInsumo('B-Salsa', { tipo: 'salsa' });
    const extra = await crearExtra('B-ExtraInsumo', { insumoId: salsa.id, cantidad: 1, unidad: 'und' });
    const plato = await crearPlato('B-PlatoSalsa', { salsas: [salsa.id] });
    await send(admin, 'delete', `/api/insumos/${salsa.id}`).expect(200);
    expect(await db('plato_salsas').where({ plato_id: plato.id })).toEqual([]);
    expect((await db('extras').where({ id: extra.id }).first()).insumo_id).toBeNull();
  });

  it('el nombre de un insumo borrado queda libre: se crea uno nuevo, también desde una compra', async () => {
    const ins = await crearInsumo('B-InsumoReutilizado');
    await send(admin, 'delete', `/api/insumos/${ins.id}`).expect(200);
    const nuevo = await crearInsumo('B-InsumoReutilizado', { unidad: 'kg', stock: 7 });
    expect(nuevo.id).not.toBe(ins.id);
    expect(nuevo).toMatchObject({ unidad: 'kg', stock: 7 });
    await send(admin, 'delete', `/api/insumos/${nuevo.id}`).expect(200);
    const c = await send(admin, 'post', '/api/compras', { nuevoInsumo: { nombre: 'B-InsumoReutilizado', unidad: 'und' }, cantidad: 3, unidad: 'und', costo: 10 }).expect(201);
    expect(c.body.insumo.id).not.toBe(ins.id);
    expect(Number((await db('insumos').where({ id: c.body.insumo.id }).first()).stock)).toBe(3);
  });

  it('borrar una compra la elimina y resta del stock lo que sumó', async () => {
    const ins = await crearInsumo('B-CompraBorrada', { stock: 0, stockReferencia: 0 });
    const c = (await send(admin, 'post', '/api/compras', { insumoId: ins.id, cantidad: 5, unidad: 'und', costo: 7000 }).expect(201)).body;
    const reporte = '/api/reportes/ventas?desde=' + hoy() + '&hasta=' + hoy();
    const conCompra = (await admin.get(reporte).expect(200)).body.compras;
    expect(Number((await db('insumos').where({ id: ins.id }).first()).stock)).toBe(5);
    await send(admin, 'delete', `/api/compras/${c.id}`).expect(200);
    expect(await existe('compras', { id: c.id })).toBe(false);
    expect(Number((await db('insumos').where({ id: ins.id }).first()).stock)).toBe(0);
    expect((await db('bitacora').orderBy('id', 'desc').first()).accion).toContain('Eliminó la compra');
    expect((await admin.get('/api/compras')).body.map(x => x.id)).not.toContain(c.id);
    expect((await admin.get(reporte).expect(200)).body.compras).toBe(conCompra - 7000);
    await send(admin, 'delete', `/api/compras/${c.id}`).expect(404);
  });

  it('un plato borrado no admite promociones nuevas', async () => {
    const plato = await crearPlato('B-PlatoSinPromo');
    await send(admin, 'delete', `/api/admin/platos/${plato.id}`).expect(200);
    await send(admin, 'post', '/api/promociones', { nombre: 'Promo borrada', tipo: 'porcentaje', alcance: 'plato', platoId: plato.id, valor: 10, inicio: dia(-1), fin: dia(1) }).expect(400);
  });
});

describe('Borrado real · surtidores, promociones, métodos de pago y sonidos', () => {
  it('el surtidor borrado desaparece y deja sin surtidor a sus insumos y compras', async () => {
    const sur = await crearSurtidor('B-Surtidor');
    const ins = await crearInsumo('B-InsSurtidor', { surtidorId: sur.id });
    await send(admin, 'delete', `/api/surtidores/${sur.id}`).expect(200);
    expect(await existe('surtidores', { id: sur.id })).toBe(false);
    expect((await admin.get('/api/surtidores')).body.map(s => s.id)).not.toContain(sur.id);
    expect((await db('insumos').where({ id: ins.id }).first()).surtidor_id).toBeNull();
    await send(admin, 'put', `/api/surtidores/${sur.id}`, { nombre: 'No editable' }).expect(404);
    const otro = await crearSurtidor('B-Surtidor');
    expect(otro.id).not.toBe(sur.id);
  });

  it('la promoción borrada ya no aplica ni existe, y el pedido conserva el descuento aplicado', async () => {
    const p = await crearPromo({ nombre: 'B-Promo' });
    const antes = (await send(await agente(app), 'post', '/api/pedidos/cotizar', web())).body;
    expect(antes.descuentoPromo).toBeGreaterThan(0);
    const ped = (await mesa()).body.pedido;
    expect(ped.promocion).toMatchObject({ nombre: 'B-Promo' });
    await send(admin, 'delete', `/api/promociones/${p.id}`).expect(200);
    expect(await existe('promociones', { id: p.id })).toBe(false);
    expect((await admin.get('/api/promociones')).body.map(x => x.id)).not.toContain(p.id);
    expect((await request(app).get('/api/public/config')).body.promociones.map(x => x.id)).not.toContain(p.id);
    expect((await send(await agente(app), 'post', '/api/pedidos/cotizar', web())).body.descuentoPromo).toBe(0);
    await send(admin, 'put', `/api/promociones/${p.id}`, { valor: 5 }).expect(404);
    const guardado = (await admin.get(`/api/pedidos/${ped.id}`)).body;
    expect(guardado.descuentoPromo).toBe(ped.descuentoPromo);
    expect(guardado.promocion.nombre).toBe('B-Promo');
  });

  it('el método de pago borrado desaparece; los pedidos que lo usaron quedan sin método y con el mismo total', async () => {
    const m = (await send(admin, 'post', '/api/metodos-pago', { nombre: 'B-Metodo', activo: true }).expect(201)).body;
    const ped = (await send(await agente(app), 'post', '/api/pedidos', web({ metodoPago: m.codigo })).expect(201)).body.pedido;
    await send(admin, 'delete', `/api/metodos-pago/${m.codigo}`).expect(200);
    expect(await existe('metodos_pago', { codigo: m.codigo })).toBe(false);
    expect((await admin.get('/api/metodos-pago')).body.map(x => x.codigo)).not.toContain(m.codigo);
    expect((await request(app).get('/api/public/config')).body.pagos.map(x => x.codigo)).not.toContain(m.codigo);
    const despues = (await admin.get(`/api/pedidos/${ped.id}`)).body;
    expect(despues.metodoPago).toBeNull();
    expect(despues.total).toBe(ped.total);
    await send(await agente(app), 'post', '/api/pedidos', web({ metodoPago: m.codigo })).expect(400);
    await send(admin, 'put', `/api/metodos-pago/${m.codigo}`, { activo: false }).expect(404);
    const otro = (await send(admin, 'post', '/api/metodos-pago', { nombre: 'B-Metodo' }).expect(201)).body;
    expect(otro.nombre).toBe('B-Metodo');
  });

  it('el combo borrado se va con sus platos y los pedidos conservan su copia', async () => {
    const plato = menu.find(p => p.nombre === 'Hamburguesa');
    const combo = (await send(admin, 'post', '/api/combos', { nombre: 'B-Combo', precio: 9000,
      platos: [{ platoId: plato.id, varianteId: plato.variantes[0].id, cantidad: 1 }] }).expect(201)).body;
    const ped = (await mesa(ana, { items: [{ comboId: combo.id }] })).body.pedido;
    await send(admin, 'delete', `/api/combos/${combo.id}`).expect(200);
    expect(await existe('combos', { id: combo.id })).toBe(false);
    expect(await db('combo_platos').where({ combo_id: combo.id })).toEqual([]);
    expect((await admin.get('/api/combos')).body.map(c => c.id)).not.toContain(combo.id);
    const guardado = (await admin.get(`/api/pedidos/${ped.id}`)).body;
    expect(guardado.items[0]).toMatchObject({ nombre: 'B-Combo', precioUnitario: 9000 });
    await send(admin, 'delete', `/api/combos/${combo.id}`).expect(404);
  });

  it('el sonido borrado desaparece y la configuración vuelve a la campana', async () => {
    const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.from([36, 0, 0, 0]), Buffer.from('WAVEfmt '), Buffer.alloc(40)]);
    const s = (await send(admin, 'post', '/api/sonidos', { nombre: 'B-Sonido', audioUrl: 'data:audio/wav;base64,' + wav.toString('base64') }).expect(201)).body;
    await send(admin, 'put', '/api/config', { sonido: s.codigo }).expect(200);
    await send(admin, 'delete', `/api/sonidos/${s.id}`).expect(200);
    expect(await existe('sonidos', { id: s.id })).toBe(false);
    expect((await admin.get('/api/sonidos')).body.map(x => x.id)).not.toContain(s.id);
    expect((await admin.get('/api/config')).body.sonido).toBe('campana');
    await send(admin, 'post', `/api/sonidos/${s.id}/restaurar`, {}).expect(404);
  });
});

describe('Borrado real · usuarios y medidas', () => {
  it('el usuario borrado desaparece, cierra sus sesiones y libera su nombre', async () => {
    const creado = (await send(admin, 'post', '/api/usuarios', { usuario: 'borrado1', nombre: 'Borrada', clave: 'Borrado-2026', rol: 'mesera' }).expect(201)).body;
    await db('usuarios').where({ id: creado.id }).update({ debe_cambiar_clave: false });
    const sesion = await entrar(app, 'borrado1', 'Borrado-2026');
    const ped = (await mesa(sesion)).body.pedido;
    await send(admin, 'delete', `/api/usuarios/${creado.id}`).expect(200);
    expect(await existe('usuarios', { id: creado.id })).toBe(false);
    expect((await admin.get('/api/usuarios')).body.map(u => u.id)).not.toContain(creado.id);
    await sesion.get('/api/auth/me').expect(401);
    const invitado = await agente(app);
    await send(invitado, 'post', '/api/auth/login', { usuario: 'borrado1', clave: 'Borrado-2026' }).expect(401);
    await send(admin, 'put', `/api/usuarios/${creado.id}`, { nombre: 'No editable' }).expect(404);
    expect((await admin.get(`/api/pedidos/${ped.id}`)).body.mesera).toBeNull(); // el pedido sigue, sin mesera enlazada
    await send(admin, 'post', '/api/usuarios', { usuario: 'borrado1', nombre: 'Otra', clave: 'Borrado-2026', rol: 'mesera' }).expect(201);
  });

  it('borrar una medida propia la elimina, pero si está en uso responde 409', async () => {
    const c = (await send(admin, 'post', '/api/unidades', { codigo: 'bdx', nombre: 'Borrable', familia: 'borrado', factor: 1 }).expect(201)).body;
    await send(admin, 'delete', `/api/unidades/${c.id}`).expect(200);
    expect(await existe('unidades_medida', { id: c.id })).toBe(false);
    expect((await admin.get('/api/unidades')).body.map(u => u.codigo)).not.toContain('bdx');
    const u = (await send(admin, 'post', '/api/unidades', { codigo: 'bdy', nombre: 'EnUso', familia: 'borrado2', factor: 1 }).expect(201)).body;
    await crearInsumo('B-InsMedida', { unidad: 'bdy' });
    const res = await send(admin, 'delete', `/api/unidades/${u.id}`).expect(409);
    expect(res.body.code).toBe('EN_USO');
    expect(await existe('unidades_medida', { id: u.id })).toBe(true);
    await db('insumos').where({ nombre: 'B-InsMedida' }).del();
    await send(admin, 'delete', `/api/unidades/${u.id}`).expect(200);
  });
});

describe('Borrado real · reiniciar reportes', () => {
  let cobrado, vivo, sinPagar, cancelado, compra, antes;

  it('borra de verdad los pedidos cobrados y cancelados y todas las compras; deja los demás intactos', async () => {
    await db('pedidos').del(); // parte de cero: los pedidos de las pruebas anteriores del archivo no cuentan
    cobrado = (await mesa()).body.pedido;
    await send(admin, 'patch', `/api/pedidos/${cobrado.id}/estado`, { estado: 'entregado' }).expect(200);
    await send(ana, 'post', `/api/pedidos/${cobrado.id}/pago`, { metodoPago: 'ef' }).expect(200);
    sinPagar = (await mesa()).body.pedido;
    await send(admin, 'patch', `/api/pedidos/${sinPagar.id}/estado`, { estado: 'entregado' }).expect(200);
    cancelado = (await mesa()).body.pedido;
    await send(admin, 'patch', `/api/pedidos/${cancelado.id}/estado`, { estado: 'cancelado' }).expect(200);
    vivo = (await mesa()).body.pedido;
    const ins = await crearInsumo('B-CompraReinicio');
    compra = (await send(admin, 'post', '/api/compras', { insumoId: ins.id, cantidad: 1, unidad: 'und', costo: 33 }).expect(201)).body;
    antes = {
      insumos: await db('insumos').select('id', 'stock', 'stock_referencia', 'costo').orderBy('id'),
      platos: (await db('platos').select('id')).map(f => f.id),
      usuarios: (await db('usuarios').select('id')).map(f => f.id),
      config: (await db('config').where({ clave: 'general' }).first()).valor,
      puntos: await db('puntos_clientes').select('celular', 'saldo').orderBy('celular'),
      itemsVivo: await db('pedido_items').where({ pedido_id: vivo.id }),
    };
    const r = await send(admin, 'post', '/api/admin/reiniciar-reportes', { confirmar: 'BORRAR' }).expect(200);
    expect(r.body).toMatchObject({ ok: true, pedidos: expect.any(Number), compras: expect.any(Number) });
    expect(r.body.pedidos).toBeGreaterThanOrEqual(2);
    expect(r.body.compras).toBeGreaterThanOrEqual(1);
    for (const id of [cobrado.id, cancelado.id]) {
      expect(await existe('pedidos', { id })).toBe(false);
      expect(await db('pedido_items').where({ pedido_id: id })).toEqual([]);
    }
    for (const id of [vivo.id, sinPagar.id]) expect(await existe('pedidos', { id })).toBe(true);
    expect(await db('pedido_items').where({ pedido_id: vivo.id })).toEqual(antes.itemsVivo);
    expect(await db('compras')).toEqual([]);
    expect(await existe('compras', { id: compra.id })).toBe(false);
    expect(await db('insumos').select('id', 'stock', 'stock_referencia', 'costo').orderBy('id')).toEqual(antes.insumos);
    expect((await db('platos').select('id')).map(f => f.id)).toEqual(antes.platos);
    expect((await db('usuarios').select('id')).map(f => f.id)).toEqual(antes.usuarios);
    expect((await db('config').where({ clave: 'general' }).first()).valor).toEqual(antes.config);
    expect(await db('puntos_clientes').select('celular', 'saldo').orderBy('celular')).toEqual(antes.puntos);
  });

  it('los pedidos borrados no salen en listas, facturas ni reportes; los demás sí', async () => {
    const lista = (await admin.get('/api/pedidos?desde=' + hoy() + '&hasta=' + hoy()).expect(200)).body.map(p => p.id);
    expect(lista).toContain(vivo.id);
    expect(lista).not.toContain(cobrado.id);
    await admin.get(`/api/pedidos/${cobrado.id}`).expect(404);
    const facturas = (await admin.get('/api/facturas?porPagina=100').expect(200)).body.facturas.map(f => f.id);
    expect(facturas).toContain(sinPagar.id);
    expect(facturas).not.toContain(cobrado.id);
    const rep = (await admin.get('/api/reportes/ventas?desde=' + hoy() + '&hasta=' + hoy()).expect(200)).body;
    expect(rep.cobrado).toBe(0);
    expect(rep.compras).toBe(0);
    expect(rep.pedidos).toBe(2); // el que sigue en curso y el entregado sin cobrar
    expect((await admin.get('/api/compras').expect(200)).body).toEqual([]);
  });

  it('tras borrar, ninguna estadística cuenta pedidos borrados y el pedido por cobrar se puede cobrar desde Facturas', async () => {
    const est = (await admin.get('/api/promociones/estadisticas').expect(200)).body;
    expect(est.pedidos).toBe(2);
    await send(admin, 'post', `/api/pedidos/${sinPagar.id}/pago`, { metodoPago: 'ef' }).expect(200); // rol cocina cobra
    const f = (await admin.get('/api/facturas?porPagina=100').expect(200)).body.facturas.find(x => x.id === sinPagar.id);
    expect(f).toMatchObject({ pagoEstado: 'pagado', cobradoPor: { nombre: expect.any(String) } });
  });

  it('exige confirmar con BORRAR', async () => {
    await send(admin, 'post', '/api/admin/reiniciar-reportes', {}).expect(400);
    await send(admin, 'post', '/api/admin/reiniciar-reportes', { confirmar: 'borrar' }).expect(400);
    await send(ana, 'post', '/api/admin/reiniciar-reportes', { confirmar: 'BORRAR' }).expect(403);
  });

  it('la tirilla del cliente de un pedido borrado ya no existe', async () => {
    const cliente = await agente(app);
    const p = (await send(cliente, 'post', '/api/pedidos', web()).expect(201)).body;
    await send(admin, 'patch', `/api/pedidos/${p.pedido.id}/estado`, { estado: 'entregado' }).expect(200);
    await send(ana, 'post', `/api/pedidos/${p.pedido.id}/pago`, { metodoPago: 'ef' }).expect(200);
    await send(admin, 'post', '/api/admin/reiniciar-reportes', { confirmar: 'BORRAR' }).expect(200);
    await request(app).get(`/api/pedidos/${p.pedido.id}?token=${p.token}`).expect(404);
  });
});

describe('Borrado real · el código nuevo ya no filtra ni escribe las columnas viejas', () => {
  it('borrar no deja filas marcadas con eliminado_en ni archivado_en', async () => {
    const plato = await crearPlato('B-Marcas');
    const ins = await crearInsumo('B-MarcasIns');
    await send(admin, 'delete', `/api/admin/platos/${plato.id}`).expect(200);
    await send(admin, 'delete', `/api/insumos/${ins.id}`).expect(200);
    for (const [tabla, col] of [['platos', 'eliminado_en'], ['insumos', 'eliminado_en'], ['compras', 'archivado_en'], ['pedidos', 'archivado_en'], ['bitacora', 'archivado_en']]) {
      expect((await db(tabla).whereNotNull(col).count({ n: '*' }).first()).n).toBe(0);
    }
  });

  it('una fila con eliminado_en (dato viejo) igual se lista: la API ya no mira esa columna', async () => {
    const extra = await crearExtra('B-DatoViejo');
    await db('extras').where({ id: extra.id }).update({ eliminado_en: db.fn.now() });
    expect((await admin.get('/api/admin/extras')).body.map(e => e.id)).toContain(extra.id);
    await db('extras').where({ id: extra.id }).update({ eliminado_en: null });
  });
});
