import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Reporte from './Reporte.jsx';
import Facturas from './Facturas.jsx';
import { mockApi, renderWith } from '../test/helpers.jsx';
import { pedido, platos } from './fixtures.js';

const llamada = (f, metodo, url) => f.mock.calls.find(([u, o]) => String(u).split('?')[0] === url && (o?.method || 'GET') === metodo);
const cuerpo = (f, metodo, url) => JSON.parse(llamada(f, metodo, url)[1].body);
const rep = { total: 0, pedidos: 0, compras: 0, porPlato: [], porMetodo: [], porDia: [] };
const rutas = {
  'GET /api/auth/csrf': { csrfToken: 't' }, 'GET /api/reportes/ventas': rep, 'GET /api/pedidos': [], 'GET /api/compras': [], 'GET /api/admin/platos': platos,
  'GET /api/facturas': { total: 1, pagina: 1, porPagina: 20, paginas: 1, facturas: [pedido({ id: 7, cliente: 'Luz', total: 25000 })] },
};
const llamadasRep = f => f.mock.calls.filter(([u]) => String(u).startsWith('/api/reportes/ventas')).length;

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); document.querySelectorAll('.toast:not([role])').forEach(e => e.remove()); });

describe('Reiniciar reportes y archivar facturas', () => {
  it('Reporte: el botón reinicia con confirmación y recarga los datos', async () => {
    const f = mockApi({ ...rutas, 'POST /api/admin/reiniciar-reportes': { ok: true, pedidos: 5, compras: 2, bitacora: 9 } });
    renderWith(<Reporte />);
    await userEvent.click(await screen.findByRole('button', { name: 'Reiniciar reportes' }));
    const d = within(screen.getByRole('dialog'));
    const ok = d.getByRole('button', { name: 'Reiniciar reportes' });
    expect(ok).toBeDisabled();
    await userEvent.type(d.getByLabelText(/Escribe BORRAR/), 'BORRAR');
    const n = llamadasRep(f);
    await userEvent.click(ok);
    expect(cuerpo(f, 'POST', '/api/admin/reiniciar-reportes')).toEqual({ confirmar: 'BORRAR' });
    expect(await screen.findByText(/Se archivaron 5 pedido/)).toBeInTheDocument();
    await vi.waitFor(() => expect(llamadasRep(f)).toBeGreaterThan(n));
  });

  it('Facturas: Archivar todo pide confirmación, archiva y recarga', async () => {
    const f = mockApi({ ...rutas, 'POST /api/admin/archivar-facturas': { ok: true, facturas: 1 } });
    renderWith(<Facturas />);
    await screen.findByText('Luz');
    await userEvent.click(screen.getByRole('button', { name: 'Archivar todo' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    expect(llamada(f, 'POST', '/api/admin/archivar-facturas')).toBeUndefined();
    await userEvent.click(screen.getByRole('button', { name: 'Archivar todo' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Archivar todo' }));
    await vi.waitFor(() => expect(cuerpo(f, 'POST', '/api/admin/archivar-facturas')).toEqual({ confirmar: 'ARCHIVAR' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('Facturas: el filtro de archivados se manda a la API', async () => {
    const f = mockApi(rutas);
    renderWith(<Reporte />);
    await userEvent.click(await screen.findByRole('button', { name: 'Facturas' }));
    await userEvent.selectOptions(screen.getByLabelText('Archivados'), 'Solo archivado');
    await vi.waitFor(() => expect(f.mock.calls.some(([u]) => /facturas\?.*archivados=solo/.test(u))).toBe(true));
  });
});
