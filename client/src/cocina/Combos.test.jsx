import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Promociones from './Promociones.jsx';
import Combos from './Combos.jsx';
import EstadisticasPromos from './EstadisticasPromos.jsx';
import PuntosFidelidad from './PuntosFidelidad.jsx';
import { mockApi, renderWith } from '../test/helpers.jsx';
import { platos } from './fixtures.js';

const csrf = { 'GET /api/auth/csrf': { csrfToken: 't' } };
const llamada = (f, metodo, url) => f.mock.calls.find(([u, o]) => u === url && (o?.method || 'GET') === metodo);
const cuerpo = (f, metodo, url) => JSON.parse(llamada(f, metodo, url)[1].body);
const COMBO = { id: 5, nombre: 'Combo Duo', descripcion: null, precio: 17000, activo: true, vigente: true, ahorro: 2000, fechaLimite: '2026-12-31',
  mediaUrl: null, mediaTipo: null, componentes: [{ platoId: 1, varianteId: 1, nombre: 'Pizza', variante: 'Pequeña', cantidad: 1 }, { platoId: 2, varianteId: 2, nombre: 'Gaseosa', variante: 'Personal', cantidad: 1 }] };
const solo = (activos, eliminados) => (_b, url) => (url.includes('eliminados=1') ? eliminados : activos);

beforeEach(() => { vi.stubGlobal('confirm', vi.fn(() => true)); });
afterEach(() => { document.querySelectorAll('.toast:not([role])').forEach(e => e.remove()); });

describe('Combos (cocina)', () => {
  const base = { ...csrf, 'GET /api/admin/platos': platos };

  it('lista los combos con sus componentes, precio y ahorro', async () => {
    mockApi({ ...base, 'GET /api/combos': [COMBO] });
    renderWith(<Combos />);
    expect(await screen.findByText('Combo Duo')).toBeInTheDocument();
    expect(screen.getByText('1× Pizza (Pequeña) + 1× Gaseosa (Personal)')).toBeInTheDocument();
    expect(screen.getByText(/\$17\.000 · ahorra \$2\.000 · hasta 2026-12-31/)).toBeInTheDocument();
  });

  it('crea un combo: valida y manda el cuerpo a POST /api/combos', async () => {
    const f = mockApi({ ...base, 'GET /api/combos': [], 'POST /api/combos': { status: 201, body: { id: 9 } } });
    renderWith(<Combos />);
    await userEvent.click(await screen.findByRole('button', { name: '+ Nuevo combo' }));
    const dlg = within(screen.getByRole('dialog', { name: 'Nuevo combo' }));
    await userEvent.click(dlg.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Escribe el nombre', { selector: '.toast' })).toBeInTheDocument();
    expect(llamada(f, 'POST', '/api/combos')).toBeUndefined();

    await userEvent.type(dlg.getByLabelText('Nombre'), 'Duo');
    await userEvent.selectOptions(dlg.getByLabelText('Plato 1'), 'Pizza');
    await userEvent.selectOptions(dlg.getByLabelText('Tamaño 1'), 'Pequeña · $16.000');
    await userEvent.type(dlg.getByLabelText('Precio del combo ($)'), '15000');
    expect(dlg.getByText(/Por separado costaría \$16\.000 · el cliente ahorra \$1\.000/)).toBeInTheDocument();
    await userEvent.click(dlg.getByRole('button', { name: 'Guardar' }));
    await vi.waitFor(() => expect(llamada(f, 'POST', '/api/combos')).toBeTruthy());
    expect(cuerpo(f, 'POST', '/api/combos')).toEqual({
      nombre: 'Duo', descripcion: null, precio: 15000, activo: true, fechaLimite: null, platos: [{ platoId: 1, varianteId: 1, cantidad: 1 }],
    });
  });

  it('edita un combo con PUT, sin mandar media si no cambió', async () => {
    const f = mockApi({ ...base, 'GET /api/combos': [COMBO], 'PUT /api/combos/5': { id: 5 } });
    renderWith(<Combos />);
    await userEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    const dlg = within(screen.getByRole('dialog', { name: 'Editar combo' }));
    const precio = dlg.getByLabelText('Precio del combo ($)');
    await userEvent.clear(precio);
    await userEvent.type(precio, '18000');
    await userEvent.click(dlg.getByRole('button', { name: 'Guardar' }));
    await vi.waitFor(() => expect(llamada(f, 'PUT', '/api/combos/5')).toBeTruthy());
    const b = cuerpo(f, 'PUT', '/api/combos/5');
    expect(b).toMatchObject({ nombre: 'Combo Duo', precio: 18000, fechaLimite: '2026-12-31' });
    expect(b).not.toHaveProperty('media');
  });

  it('elimina (archiva) con confirmación y lo restaura desde "Ver combos eliminados"', async () => {
    const f = mockApi({ ...base, 'GET /api/combos': solo([COMBO], [{ ...COMBO, id: 6, nombre: 'Combo viejo', eliminadoEn: '2026-11-20T15:00:00Z' }]),
      'DELETE /api/combos/5': { ok: true }, 'POST /api/combos/6/restaurar': { id: 6 } });
    renderWith(<Combos />);
    await userEvent.click(await screen.findByRole('button', { name: 'Eliminar' }));
    expect(confirm).toHaveBeenCalled();
    await vi.waitFor(() => expect(llamada(f, 'DELETE', '/api/combos/5')).toBeTruthy());
    await userEvent.click(screen.getByRole('button', { name: 'Ver combos eliminados' }));
    const fila = (await screen.findByText('Combo viejo')).closest('tr');
    await userEvent.click(within(fila).getByRole('button', { name: 'Restaurar' }));
    await vi.waitFor(() => expect(llamada(f, 'POST', '/api/combos/6/restaurar')).toBeTruthy());
  });
});

describe('Estadísticas de promociones', () => {
  const EST = {
    promociones: { pedidos: 4, descuentoTotal: 9000, porcentajePedidos: 20, ticketPromedioConPromo: 30000, ticketPromedioSinPromo: 25000,
      porPromocion: [{ promocionId: 1, nombre: '2x1 Burger', pedidos: 4, descuento: 9000, ingresos: 90000 }] },
    combos: { unidades: 7, ingresos: 210000, porcentajeVentas: 35,
      estrella: { comboId: 5, nombre: 'Combo Duo', unidades: 5, ingresos: 150000, mediaUrl: '/api/public/medios/combo/5?v=1', mediaTipo: 'imagen' },
      porCombo: [{ comboId: 5, nombre: 'Combo Duo', unidades: 5, pedidos: 5, ingresos: 150000, eliminado: false }, { comboId: 6, nombre: 'Combo viejo', unidades: 2, pedidos: 2, ingresos: 60000, eliminado: true }] },
  };

  it('muestra KPIs, combo estrella con su imagen e ingresos por promo y combo', async () => {
    mockApi({ 'GET /api/promociones/estadisticas': EST });
    renderWith(<EstadisticasPromos />);
    expect(await screen.findByText('Combos vendidos')).toBeInTheDocument();
    expect(screen.getByText('$210.000')).toBeInTheDocument();
    const estrella = within(screen.getByLabelText('Combo estrella'));
    expect(estrella.getByRole('heading', { name: 'Combo Duo' })).toBeInTheDocument();
    expect(estrella.getByRole('img', { name: 'Combo Duo' })).toHaveAttribute('src', '/api/public/medios/combo/5?v=1');
    expect(screen.getByText('2x1 Burger')).toBeInTheDocument();
    expect(screen.getByText('Combo viejo (eliminado)')).toBeInTheDocument();
  });

  it('filtra por fechas', async () => {
    const f = mockApi({ 'GET /api/promociones/estadisticas': EST });
    renderWith(<EstadisticasPromos />);
    await screen.findByText('Combos vendidos');
    await userEvent.type(screen.getByLabelText('Desde'), '2026-11-01');
    await vi.waitFor(() => expect(f.mock.calls.some(([u]) => u === '/api/promociones/estadisticas?desde=2026-11-01')).toBe(true));
  });
});

describe('Puntos de Fidelidad', () => {
  const EST = { activo: true, emitidos: 500, canjeados: 100, saldoTotal: 400, clientesActivos: 3, diasActivos: 30, clientes: 4,
    top: [{ celular: '3001112233', nombre: 'Ana', ganados: 300, canjeados: 100, saldo: 200 }],
    recientes: [{ id: 1, celular: '3001112233', nombre: 'Ana', tipo: 'ganado', puntos: 30, pedidoId: 12, creadoEn: '2026-11-20T15:00:00Z' }] };

  it('muestra estadísticas, mejores clientes, clientes con saldo y últimos movimientos', async () => {
    mockApi({ 'GET /api/puntos/estadisticas': EST, 'GET /api/puntos/clientes': [{ celular: '3001112233', nombre: 'Ana', saldo: 200 }] });
    renderWith(<PuntosFidelidad />);
    expect(await screen.findByText('Puntos emitidos')).toBeInTheDocument();
    expect(screen.getByText('500')).toBeInTheDocument();
    expect(screen.getByText('Mejores clientes')).toBeInTheDocument();
    expect(screen.getByText('#12')).toBeInTheDocument();
    expect(await screen.findByText('Ver historial')).toBeInTheDocument();
    expect(screen.getByText('Ver historial').closest('tr')).toHaveTextContent('Ana');
  });

  it('avisa si el programa está apagado y busca clientes', async () => {
    const f = mockApi({ 'GET /api/puntos/estadisticas': { ...EST, activo: false }, 'GET /api/puntos/clientes': [] });
    renderWith(<PuntosFidelidad />);
    expect(await screen.findByText(/El programa de puntos está apagado/)).toBeInTheDocument();
    expect(screen.getByText('Sin clientes')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Buscar cliente'), 'ana');
    await vi.waitFor(() => expect(f.mock.calls.some(([u]) => u === '/api/puntos/clientes?q=ana')).toBe(true));
  });
});

describe('Promociones (host)', () => {
  const rutas = { ...csrf, 'GET /api/public/config': { config: { promocionesActivas: true, combosActivos: false } }, 'GET /api/promociones': [], 'GET /api/combos': [],
    'GET /api/admin/platos': platos, 'GET /api/promociones/estadisticas': null, 'GET /api/puntos/estadisticas': null, 'GET /api/puntos/clientes': [] };

  it('los interruptores reflejan la configuración y guardan con PUT /api/config', async () => {
    const f = mockApi({ ...rutas, 'PUT /api/config': { ok: true } });
    renderWith(<Promociones />);
    const combos = await screen.findByLabelText('Combos habilitados');
    await vi.waitFor(() => expect(combos).not.toBeChecked());
    expect(screen.getByLabelText('Promociones habilitadas')).toBeChecked();
    await userEvent.click(combos);
    await vi.waitFor(() => expect(cuerpo(f, 'PUT', '/api/config')).toEqual({ combosActivos: true }));
    await userEvent.click(screen.getByLabelText('Promociones habilitadas'));
    await vi.waitFor(() => expect(f.mock.calls.filter(([u, o]) => u === '/api/config' && o?.method === 'PUT')).toHaveLength(2));
  });

  it('navega entre Promociones, Combos, Estadísticas y Puntos de Fidelidad', async () => {
    mockApi(rutas);
    renderWith(<Promociones />);
    const tab = n => screen.getByRole('button', { name: n });
    expect(tab('Promociones')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(tab('Combos'));
    expect(await screen.findByRole('button', { name: '+ Nuevo combo' })).toBeInTheDocument();
    await userEvent.click(tab('Estadísticas'));
    expect(await screen.findByRole('heading', { name: 'Estadísticas' })).toBeInTheDocument();
    await userEvent.click(tab('Puntos de Fidelidad'));
    expect(await screen.findByRole('heading', { name: 'Clientes y puntos' })).toBeInTheDocument();
    expect(tab('Puntos de Fidelidad')).toHaveAttribute('aria-pressed', 'true');
  });
});
