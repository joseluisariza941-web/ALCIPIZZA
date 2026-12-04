import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Inventario from './Inventario.jsx';
import { mockApi, renderWith } from '../test/helpers.jsx';
import { compras, insumos, surtidores } from './fixtures.js';

const llamada = (f, metodo, url) => f.mock.calls.find(([u, o]) => u === url && (o?.method || 'GET') === metodo);
const csrf = { 'GET /api/auth/csrf': { csrfToken: 't' } };

beforeEach(() => { vi.stubGlobal('confirm', vi.fn(() => true)); });
afterEach(() => { document.querySelectorAll('.toast:not([role])').forEach(e => e.remove()); });

describe('Inventario: insumo en uso, compras y unidades (borrado real)', () => {
  const base = { ...csrf, 'GET /api/insumos': insumos, 'GET /api/compras': compras, 'GET /api/surtidores': surtidores };

  it('insumo en uso: muestra los platos y reintenta con forzar tras confirmar', async () => {
    let n = 0;
    const f = mockApi({ ...base, 'DELETE /api/insumos/1': () => (++n === 1
      ? { status: 409, body: { error: 'x', code: 'EN_USO', detalles: [{ platoId: 1, plato: 'Perro caliente' }, { platoId: 2, plato: 'Pizza' }] } }
      : { ok: true }) });
    renderWith(<Inventario />);
    const fila = (await screen.findByText('Queso', { selector: 'b' })).closest('tr');
    await userEvent.click(within(fila).getByRole('button', { name: 'Eliminar' }));
    expect(await screen.findByText('Lo usan: Perro caliente, Pizza')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Quitarlo de esos platos y eliminar' }));
    expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining('Perro caliente, Pizza'));
    await vi.waitFor(() => expect(llamada(f, 'DELETE', '/api/insumos/1?forzar=1')).toBeTruthy());
    await vi.waitFor(() => expect(screen.queryByText(/Lo usan/)).toBeNull());
  });

  it('elimina una compra con aviso de que se resta del stock y se borra', async () => {
    const f = mockApi({ ...base, 'DELETE /api/compras/1': { ok: true } });
    renderWith(<Inventario />);
    const card = (await screen.findByRole('heading', { name: 'Historial de compras' })).closest('.card');
    await userEvent.click(await within(card).findByRole('button', { name: 'Eliminar' }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Se resta del stock y se borra definitivamente'));
    await vi.waitFor(() => expect(llamada(f, 'DELETE', '/api/compras/1')).toBeTruthy());
  });

  it('el selector de unidad ofrece Litros (L) y ml', async () => {
    const f = mockApi({ ...base, 'POST /api/compras': b => ({ status: 201, body: { id: 5, ...b } }) });
    renderWith(<Inventario />);
    await screen.findByText('Queso', { selector: 'b' });
    const sel = screen.getByLabelText('Unidad');
    expect([...sel.options].map(o => o.textContent)).toEqual(['und', 'g', 'kg', 'lb', 'Litros', 'ml', 'Agregar medida…']);
    await userEvent.type(screen.getByPlaceholderText('Producto (nuevo o existente)'), 'Leche');
    await userEvent.type(screen.getByPlaceholderText('Cantidad'), '2');
    await userEvent.selectOptions(sel, 'Litros');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar en inventario' }));
    await vi.waitFor(() => expect(llamada(f, 'POST', '/api/compras')).toBeTruthy());
    expect(JSON.parse(llamada(f, 'POST', '/api/compras')[1].body)).toMatchObject({ unidad: 'L', nuevoInsumo: { unidad: 'L' } });
  });
});
