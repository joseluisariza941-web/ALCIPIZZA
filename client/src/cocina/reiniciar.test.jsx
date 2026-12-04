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

describe('Reiniciar reportes y facturas', () => {
  it('Reporte: el botón reinicia con confirmación y recarga los datos', async () => {
    const f = mockApi({ ...rutas, 'POST /api/admin/reiniciar-reportes': { ok: true, pedidos: 5, compras: 2 } });
    renderWith(<Reporte />);
    await userEvent.click(await screen.findByRole('button', { name: 'Reiniciar reportes' }));
    const d = within(screen.getByRole('dialog'));
    const ok = d.getByRole('button', { name: 'Reiniciar reportes' });
    expect(ok).toBeDisabled();
    await userEvent.type(d.getByLabelText(/Escribe BORRAR/), 'BORRAR');
    const n = llamadasRep(f);
    await userEvent.click(ok);
    expect(cuerpo(f, 'POST', '/api/admin/reiniciar-reportes')).toEqual({ confirmar: 'BORRAR' });
    expect(await screen.findByText(/Se borraron 5 pedido/)).toBeInTheDocument();
    await vi.waitFor(() => expect(llamadasRep(f)).toBeGreaterThan(n));
  });

  it('Facturas: ya no ofrece archivar (el reinicio de reportes lo reemplaza)', async () => {
    const f = mockApi({ ...rutas });
    renderWith(<Facturas />);
    await screen.findByText('Luz');
    expect(screen.queryByRole('button', { name: 'Archivar todo' })).toBeNull();
    expect(llamada(f, 'POST', '/api/admin/archivar-facturas')).toBeUndefined();
  });
});
