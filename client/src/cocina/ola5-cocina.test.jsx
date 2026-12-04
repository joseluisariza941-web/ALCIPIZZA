import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Inventario from './Inventario.jsx';
import Comidas from './Comidas.jsx';
import Facturas from './Facturas.jsx';
import Clientes from './Clientes.jsx';
import EstadisticasPromos from './EstadisticasPromos.jsx';
import PuntosFidelidad from './PuntosFidelidad.jsx';
import { mockApi, renderWith } from '../test/helpers.jsx';
import { compras, extras, insumos, metodos, pedido, platos, surtidores } from './fixtures.js';

const csrf = { 'GET /api/auth/csrf': { csrfToken: 't' } };
const llamada = (f, metodo, url) => f.mock.calls.find(([u, o]) => String(u).split('?')[0] === url && (o?.method || 'GET') === metodo);
const cuerpo = (f, metodo, url) => JSON.parse(llamada(f, metodo, url)[1].body);
const llamadas = (f, url) => f.mock.calls.filter(([u]) => String(u).split('?')[0] === url).length;

const tipos = [
  { id: 1, nombre: 'Quatro', mediaUrl: null, mediaTipo: null, orden: 1, activo: true },
  { id: 2, nombre: 'Pepsi', mediaUrl: null, mediaTipo: null, orden: 2, activo: true },
];
const bebidasIns = [
  { id: 31, nombre: 'Quatro 237 ml', tipo: 'bebida', unidad: 'und', stock: 24, stockReferencia: 24, costo: 1500, surtidorId: null, tipoBebidaId: 1, tipoBebida: 'Quatro', tamano: '237 ml', invertido: 36000 },
];

beforeEach(() => { vi.stubGlobal('confirm', vi.fn(() => true)); });
afterEach(() => { vi.unstubAllGlobals(); document.querySelectorAll('.toast:not([role])').forEach(e => e.remove()); });

describe('Inventario: bebidas', () => {
  const base = { ...csrf, 'GET /api/insumos': [...insumos, ...bebidasIns], 'GET /api/compras': compras, 'GET /api/surtidores': surtidores, 'GET /api/tipos-bebida': tipos };

  it('con Bebidas pide tipo, tamaño, cantidad (und) y costo, y crea el producto al guardar', async () => {
    const f = mockApi({ ...base, 'POST /api/compras': { status: 201, body: { id: 5 } } });
    renderWith(<Inventario />);
    await screen.findByText('Queso', { selector: 'b' });
    await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'bebida');
    await userEvent.type(screen.getByPlaceholderText('Producto (nuevo o existente)'), 'Pepsi 400 ml');
    await userEvent.selectOptions(screen.getByLabelText('Tipo de bebida'), 'Pepsi');
    await userEvent.type(screen.getByLabelText('Tamaño'), '400 ml');
    await userEvent.type(screen.getByLabelText('Cantidad'), '12');
    await userEvent.type(screen.getByLabelText('Costo total COP'), '24000');
    expect(screen.getByRole('option', { name: '🏪 Compra en tienda' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Guardar en inventario' }));
    await vi.waitFor(() => expect(cuerpo(f, 'POST', '/api/compras')).toEqual({
      nuevoInsumo: { nombre: 'Pepsi 400 ml', tipo: 'bebida', tipoBebidaId: 2, tamano: '400 ml' }, cantidad: 12, unidad: 'und', costo: 24000, surtidorId: null,
    }));
  });

  it('producto existente: no pide tipo ni tamaño y registra la compra con insumoId', async () => {
    const f = mockApi({ ...base, 'POST /api/compras': { status: 201, body: { id: 5 } } });
    renderWith(<Inventario />);
    await screen.findByText('Queso', { selector: 'b' });
    await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'bebida');
    await userEvent.type(screen.getByPlaceholderText('Producto (nuevo o existente)'), 'Quatro 237 ml');
    expect(screen.queryByLabelText('Tipo de bebida')).toBeNull();
    await userEvent.type(screen.getByLabelText('Cantidad'), '6');
    await userEvent.type(screen.getByLabelText('Costo total COP'), '9000');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar en inventario' }));
    await vi.waitFor(() => expect(cuerpo(f, 'POST', '/api/compras')).toEqual({ insumoId: 31, cantidad: 6, unidad: 'und', costo: 9000, surtidorId: null }));
  });

  it('la lista muestra tipo y tamaño de las bebidas y filtra por categoría', async () => {
    mockApi(base);
    renderWith(<Inventario />);
    const tBeb = (await screen.findByRole('heading', { name: 'Bebidas' })).closest('.card');
    const fila = within(tBeb).getByText('Quatro 237 ml').closest('tr');
    expect(within(fila).getByText('Quatro')).toBeInTheDocument();
    expect(within(fila).getByText('237 ml')).toBeInTheDocument();
    expect(within(tBeb).getByRole('columnheader', { name: 'Tamaño' })).toBeInTheDocument();
    // Las bebidas no se mezclan con los insumos.
    const tIns = screen.getByRole('heading', { name: 'Insumos' }).closest('.card');
    expect(within(tIns).queryByText('Quatro 237 ml')).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('Filtrar por categoría'), 'salsa');
    expect(screen.queryByRole('heading', { name: 'Insumos' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Bebidas' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Salsas' })).toBeInTheDocument();
  });

  it('tipos de bebida: crea, reordena y muestra el mensaje si está en uso', async () => {
    const msg = 'No se puede borrar el tipo "Quatro": lo usan 1 productos de inventario y 1 bebida a la venta. Quítalo de ahí primero.';
    const f = mockApi({ ...base,
      'POST /api/tipos-bebida': { status: 201, body: { id: 3, nombre: 'Jugos' } },
      'PUT /api/tipos-bebida/orden': tipos,
      'DELETE /api/tipos-bebida/1': { status: 409, body: { code: 'EN_USO', error: msg, detalles: { productos: 1, platos: 1 } } },
    });
    renderWith(<Inventario />);
    const card = (await screen.findByRole('heading', { name: 'Tipos de bebida' })).closest('.card');
    await userEvent.click(within(card).getByRole('button', { name: 'Bajar Quatro' }));
    await vi.waitFor(() => expect(cuerpo(f, 'PUT', '/api/tipos-bebida/orden')).toEqual({ ids: [2, 1] }));
    await userEvent.click(within(card).getByRole('button', { name: 'Eliminar Quatro' }));
    expect(await within(card).findByRole('alert')).toHaveTextContent(msg);
    await userEvent.click(within(card).getByRole('button', { name: '+ Nuevo tipo de bebida' }));
    const d = within(screen.getByRole('dialog', { name: 'Nuevo tipo de bebida' }));
    await userEvent.type(d.getByLabelText('Nombre'), 'Jugos');
    await userEvent.click(d.getByRole('button', { name: 'Guardar' }));
    await vi.waitFor(() => expect(cuerpo(f, 'POST', '/api/tipos-bebida')).toEqual({ nombre: 'Jugos' }));
  });

  it('renombra un tipo con PUT', async () => {
    const f = mockApi({ ...base, 'PUT /api/tipos-bebida/2': { id: 2 } });
    renderWith(<Inventario />);
    await userEvent.click(await screen.findByRole('button', { name: 'Editar Pepsi' }));
    const d = within(screen.getByRole('dialog', { name: 'Editar tipo de bebida' }));
    await userEvent.clear(d.getByLabelText('Nombre'));
    await userEvent.type(d.getByLabelText('Nombre'), 'Pepsi Light');
    await userEvent.click(d.getByRole('button', { name: 'Guardar' }));
    await vi.waitFor(() => expect(cuerpo(f, 'PUT', '/api/tipos-bebida/2')).toEqual({ nombre: 'Pepsi Light' }));
  });
});

describe('Comidas: pestañas Platos · Bebidas · Extras', () => {
  const ficha = { id: 8, nombre: 'Quatro', emoji: '🥤', categoria: 'Bebidas', activo: true, tipoBebidaId: 1, imagenUrl: '',
    variantes: [{ id: 3, nombre: '237 ml', precio: 3000, multiplicador: 1, insumoId: 31 }], ingredientes: [], salsas: [], extras: [] };
  const productos = [
    { insumoId: 31, nombre: 'Quatro 237 ml', tamano: '237 ml', unidad: 'und', stock: 24, costo: 1500, enVenta: { platoId: 8, varianteId: 3, precio: 3000 } },
    { insumoId: 32, nombre: 'Quatro 1.5 L', tamano: '1.5 L', unidad: 'und', stock: 6, costo: 4000, enVenta: null },
  ];
  const base = { ...csrf, 'GET /api/admin/platos': [platos[0], ficha], 'GET /api/admin/extras': extras, 'GET /api/insumos': insumos,
    'GET /api/tipos-bebida': tipos, 'GET /api/tipos-bebida/1/productos': productos, 'GET /api/tipos-bebida/2/productos': [{ insumoId: 40, nombre: 'Pepsi 400 ml', tamano: '400 ml', unidad: 'und', stock: 0, costo: 0, enVenta: null }] };

  it('tiene las tres pestañas y la ficha de bebida no sale en Platos', async () => {
    mockApi(base);
    renderWith(<Comidas />);
    await screen.findByText('Pizza', { selector: 'b' });
    expect(screen.queryByText('Quatro', { selector: 'b' })).toBeNull();
    for (const n of ['Platos', 'Bebidas', 'Extras']) expect(screen.getByRole('button', { name: n })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Bebidas' }));
    const fila = (await screen.findByText('Quatro', { selector: 'b' })).closest('tr');
    expect(within(fila).getByText('237 ml $3.000')).toBeInTheDocument();
    expect(screen.queryByText('Pizza', { selector: 'b' })).toBeNull();
  });

  it('crea una ficha: elige el tipo, propone los tamaños del inventario y guarda con precio', async () => {
    const f = mockApi({ ...base, 'POST /api/admin/platos': b => ({ status: 201, body: { id: 9, ...b } }) });
    renderWith(<Comidas />);
    await userEvent.click(await screen.findByRole('button', { name: 'Bebidas' }));
    await userEvent.click(await screen.findByRole('button', { name: '+ Nueva bebida' }));
    const d = within(await screen.findByRole('dialog', { name: 'Nueva bebida' }));
    expect(d.getByText('Elegir el tipo de bebida')).toBeInTheDocument();
    await userEvent.selectOptions(d.getByLabelText('Tipo de bebida'), 'Pepsi');
    expect(await d.findByText('Pepsi 400 ml')).toBeInTheDocument();
    expect(d.getByText(/Producto del inventario:/)).toBeInTheDocument();
    expect(d.getByText('Tamaños y precios', { exact: false })).toBeInTheDocument();
    expect(d.getByLabelText('Consumo de Pepsi 400 ml')).toHaveValue('1');
    // Sin precio no guarda.
    await userEvent.click(d.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Escribe el precio de venta de Pepsi 400 ml')).toBeInTheDocument();
    expect(llamada(f, 'POST', '/api/admin/platos')).toBeUndefined();
    await userEvent.type(d.getByLabelText('Precio de venta de Pepsi 400 ml'), '3500');
    await userEvent.click(d.getByRole('button', { name: 'Guardar' }));
    await vi.waitFor(() => expect(cuerpo(f, 'POST', '/api/admin/platos')).toEqual({
      nombre: 'Pepsi', emoji: '🥤', categoria: 'Bebidas', activo: true, tipoBebidaId: 2,
      variantes: [{ nombre: '400 ml', precio: 3500, multiplicador: 1, insumoId: 40 }], ingredientes: [], salsas: [], extras: [],
    }));
  });

  it('edita una ficha: conserva el tamaño, permite agregar otro y quitar con ✕', async () => {
    const f = mockApi({ ...base, 'PUT /api/admin/platos/8': b => ({ id: 8, ...b }) });
    renderWith(<Comidas />);
    await userEvent.click(await screen.findByRole('button', { name: 'Bebidas' }));
    const fila = (await screen.findByText('Quatro', { selector: 'b' })).closest('tr');
    await userEvent.click(within(fila).getByRole('button', { name: 'Editar' }));
    const d = within(await screen.findByRole('dialog', { name: 'Editar bebida' }));
    expect(await d.findByText('Quatro 237 ml')).toBeInTheDocument();
    await userEvent.selectOptions(d.getByLabelText('Agregar tamaño'), '32');
    await userEvent.type(d.getByLabelText('Precio de venta de Quatro 1.5 L'), '7000');
    await userEvent.click(d.getByRole('button', { name: 'Guardar' }));
    await vi.waitFor(() => expect(cuerpo(f, 'PUT', '/api/admin/platos/8').variantes).toEqual([
      { id: 3, nombre: '237 ml', precio: 3000, multiplicador: 1, insumoId: 31 },
      { nombre: '1.5 L', precio: 7000, multiplicador: 1, insumoId: 32 },
    ]));
  });

  it('quita un tamaño con ✕ y elimina una ficha tras confirmar', async () => {
    const f = mockApi({ ...base, 'PUT /api/admin/platos/8': b => ({ id: 8, ...b }), 'DELETE /api/admin/platos/8': { ok: true } });
    renderWith(<Comidas />);
    await userEvent.click(await screen.findByRole('button', { name: 'Bebidas' }));
    const fila = (await screen.findByText('Quatro', { selector: 'b' })).closest('tr');
    await userEvent.click(within(fila).getByRole('button', { name: 'Editar' }));
    const d = within(await screen.findByRole('dialog', { name: 'Editar bebida' }));
    await userEvent.click(await d.findByRole('button', { name: 'Quitar Quatro 237 ml' }));
    await userEvent.click(d.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Agrega al menos un tamaño')).toBeInTheDocument();
    await userEvent.click(d.getByRole('button', { name: 'Cancelar' }));
    await userEvent.click(within(fila).getByRole('button', { name: 'Eliminar' }));
    expect(confirm).toHaveBeenCalled();
    await vi.waitFor(() => expect(llamada(f, 'DELETE', '/api/admin/platos/8')).toBeTruthy());
  });
});

describe('Facturas: Confirmar pago con varios métodos', () => {
  const pend = pedido({ id: 7, cliente: 'Luz', total: 30000, estado: 'listo' });
  const pagada = pedido({ id: 8, cliente: 'Ana', total: 10000, estado: 'entregado', pagoEstado: 'pagado' });
  const base = { ...csrf, 'GET /api/metodos-pago': metodos,
    'GET /api/facturas': { total: 2, pagina: 1, porPagina: 20, paginas: 1, facturas: [pend, pagada] } };

  it('solo las pendientes tienen el botón', async () => {
    mockApi(base);
    renderWith(<Facturas />);
    await screen.findByText('Luz');
    expect(screen.getAllByRole('button', { name: /Confirmar pago/ })).toHaveLength(1);
  });

  it('deshabilita confirmar hasta que la suma iguale el total y muestra lo que falta o sobra', async () => {
    const f = mockApi({ ...base, 'POST /api/pedidos/7/pago': { ...pend, pagoEstado: 'pagado' } });
    renderWith(<Facturas />);
    await screen.findByText('Luz');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar pago del pedido 7' }));
    const d = within(screen.getByRole('dialog', { name: 'Confirmar pago' }));
    const ok = d.getByRole('button', { name: 'Confirmar pago' });
    await vi.waitFor(() => expect(d.getByLabelText('Método de pago 1')).toHaveValue('nq'));
    expect(ok).toBeEnabled();
    const monto = d.getByLabelText('Monto 1');
    await userEvent.clear(monto);
    await userEvent.type(monto, '10000');
    expect(d.getByRole('status')).toHaveTextContent('Faltan $20.000');
    expect(ok).toBeDisabled();
    await userEvent.click(d.getByRole('button', { name: '+ Agregar método' }));
    expect(d.getByLabelText('Monto 2')).toHaveValue(20000);
    // El método ya usado no se ofrece de nuevo.
    expect(within(d.getByLabelText('Método de pago 2')).queryByRole('option', { name: 'Nequi' })).toBeNull();
    await userEvent.selectOptions(d.getByLabelText('Método de pago 2'), 'ef');
    await userEvent.clear(d.getByLabelText('Monto 2'));
    await userEvent.type(d.getByLabelText('Monto 2'), '25000');
    expect(d.getByRole('status')).toHaveTextContent('Sobran $5.000');
    expect(ok).toBeDisabled();
    await userEvent.clear(d.getByLabelText('Monto 2'));
    await userEvent.type(d.getByLabelText('Monto 2'), '20000');
    expect(ok).toBeEnabled();
    await userEvent.click(ok);
    await vi.waitFor(() => expect(cuerpo(f, 'POST', '/api/pedidos/7/pago')).toEqual({ pagos: [{ metodo: 'nq', monto: 10000 }, { metodo: 'ef', monto: 20000 }] }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog', { name: 'Confirmar pago' })).toBeNull());
    expect(llamadas(f, '/api/facturas')).toBeGreaterThan(1);
  });
});

describe('Clientes: editar y eliminar', () => {
  const lista = [{ celular: '3001112222', nombre: 'Luis', saldo: 120, actualizadoEn: '2026-12-01T10:00:00Z' }];
  const base = { ...csrf, 'GET /api/puntos/clientes': lista };

  it('edita nombre y celular con PUT', async () => {
    const f = mockApi({ ...base, 'PUT /api/admin/clientes/3001112222': { celular: '3009998888', nombre: 'Luis P', saldo: 120 } });
    renderWith(<Clientes />);
    await userEvent.click(await screen.findByRole('button', { name: 'Editar Luis' }));
    const d = within(screen.getByRole('dialog', { name: 'Editar cliente' }));
    await userEvent.clear(d.getByLabelText('Nombre'));
    await userEvent.type(d.getByLabelText('Nombre'), 'Luis P');
    await userEvent.clear(d.getByLabelText('Celular'));
    await userEvent.type(d.getByLabelText('Celular'), '3009998888');
    await userEvent.click(d.getByRole('button', { name: 'Guardar' }));
    await vi.waitFor(() => expect(cuerpo(f, 'PUT', '/api/admin/clientes/3001112222')).toEqual({ nombre: 'Luis P', celular: '3009998888' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar cliente' })).toBeNull());
  });

  it('muestra el error 409 CELULAR_REPETIDO y deja la ventana abierta', async () => {
    mockApi({ ...base, 'PUT /api/admin/clientes/3001112222': { status: 409, body: { code: 'CELULAR_REPETIDO', error: 'Ese celular ya es de otro cliente' } } });
    renderWith(<Clientes />);
    await userEvent.click(await screen.findByRole('button', { name: 'Editar Luis' }));
    const d = within(screen.getByRole('dialog', { name: 'Editar cliente' }));
    await userEvent.click(d.getByRole('button', { name: 'Guardar' }));
    expect(await d.findByRole('alert')).toHaveTextContent('Ese celular ya es de otro cliente');
  });

  it('elimina con confirmación que avisa que se borran sus puntos', async () => {
    const f = mockApi({ ...base, 'DELETE /api/admin/clientes/3001112222': { ok: true } });
    renderWith(<Clientes />);
    await userEvent.click(await screen.findByRole('button', { name: 'Eliminar Luis' }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Se borran también sus puntos'));
    await vi.waitFor(() => expect(llamada(f, 'DELETE', '/api/admin/clientes/3001112222')).toBeTruthy());
  });

  it('si no confirma, no elimina', async () => {
    confirm.mockReturnValue(false);
    const f = mockApi(base);
    renderWith(<Clientes />);
    await userEvent.click(await screen.findByRole('button', { name: 'Eliminar Luis' }));
    expect(llamada(f, 'DELETE', '/api/admin/clientes/3001112222')).toBeUndefined();
  });
});

describe('Promociones: reiniciar estadísticas y puntos', () => {
  const stats = { promociones: { pedidos: 3, descuentoTotal: 9000, porcentajePedidos: 10, ticketPromedioConPromo: 20000, ticketPromedioSinPromo: 25000, porPromocion: [] },
    combos: { unidades: 4, ingresos: 80000, porcentajeVentas: 20, estrella: null, porCombo: [] } };
  const cero = { promociones: { ...stats.promociones, pedidos: 0, descuentoTotal: 0 }, combos: { ...stats.combos, unidades: 0, ingresos: 0 } };

  it('Reiniciar Promociones pide BORRAR, llama a la API y recarga en cero', async () => {
    let n = 0;
    const f = mockApi({ ...csrf, 'GET /api/promociones/estadisticas': () => (n > 0 ? cero : stats), 'POST /api/admin/promociones/reiniciar': () => { n++; return { ok: true, pedidos: 3 }; } });
    renderWith(<EstadisticasPromos />);
    await screen.findByText('Pedidos con promoción');
    await userEvent.click(screen.getByRole('button', { name: 'Reiniciar Promociones' }));
    const d = within(screen.getByRole('dialog', { name: 'Reiniciar Promociones' }));
    const ok = d.getByRole('button', { name: 'Reiniciar Promociones' });
    expect(ok).toBeDisabled();
    await userEvent.type(d.getByLabelText(/Escribe BORRAR/), 'BORRAR');
    await userEvent.click(ok);
    await vi.waitFor(() => expect(cuerpo(f, 'POST', '/api/admin/promociones/reiniciar')).toEqual({ confirmar: 'BORRAR' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await vi.waitFor(() => expect(llamadas(f, '/api/promociones/estadisticas')).toBe(2));
    expect(screen.getAllByText('0').length).toBeGreaterThan(0);
  });

  it('Reiniciar Puntos de Fidelidad avisa que todos quedan con 0 puntos y recarga', async () => {
    const est = { activo: true, emitidos: 500, canjeados: 100, saldoTotal: 400, clientes: 2, clientesActivos: 2, diasActivos: 30, top: [], recientes: [] };
    const f = mockApi({ ...csrf, 'GET /api/puntos/estadisticas': est, 'GET /api/puntos/clientes': [], 'POST /api/admin/puntos/reiniciar': { ok: true, movimientos: 9, clientes: 2 } });
    renderWith(<PuntosFidelidad />);
    await screen.findByText('Puntos emitidos');
    await userEvent.click(screen.getByRole('button', { name: 'Reiniciar Puntos de Fidelidad' }));
    const d = within(screen.getByRole('dialog', { name: 'Reiniciar Puntos de Fidelidad' }));
    expect(d.getByText('Todos los clientes quedarán con 0 puntos.')).toBeInTheDocument();
    const ok = d.getByRole('button', { name: 'Reiniciar Puntos de Fidelidad' });
    expect(ok).toBeDisabled();
    await userEvent.type(d.getByLabelText(/Escribe BORRAR/), 'borrar');
    expect(ok).toBeDisabled();
    await userEvent.clear(d.getByLabelText(/Escribe BORRAR/));
    await userEvent.type(d.getByLabelText(/Escribe BORRAR/), 'BORRAR');
    await userEvent.click(ok);
    await vi.waitFor(() => expect(cuerpo(f, 'POST', '/api/admin/puntos/reiniciar')).toEqual({ confirmar: 'BORRAR' }));
    await vi.waitFor(() => expect(llamadas(f, '/api/puntos/estadisticas')).toBe(2));
    expect(llamadas(f, '/api/puntos/clientes')).toBe(2);
  });
});

describe('Cocina no ofrece ver archivados ni restaurar', () => {
  it('Inventario y Comidas no traen esos controles', async () => {
    mockApi({ ...csrf, 'GET /api/insumos': insumos, 'GET /api/compras': compras, 'GET /api/surtidores': surtidores, 'GET /api/tipos-bebida': tipos,
      'GET /api/admin/platos': platos, 'GET /api/admin/extras': extras });
    const { container, unmount } = renderWith(<Inventario />);
    await screen.findByText('Queso', { selector: 'b' });
    expect(container.textContent).not.toMatch(/ver eliminados|ver archivados|restaurar/i);
    unmount();
    const r = renderWith(<Comidas />);
    await screen.findByText('Pizza', { selector: 'b' });
    expect(r.container.textContent).not.toMatch(/ver eliminados|ver archivados|restaurar/i);
  });
});
