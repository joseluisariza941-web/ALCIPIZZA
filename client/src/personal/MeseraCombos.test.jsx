import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import MeseraPage from '../pages/MeseraPage.jsx';
import { mockApi, renderWith } from '../test/helpers.jsx';

const ANA = { id: 3, usuario: 'ana', nombre: 'Ana', rol: 'mesera', activo: true, debeCambiarClave: false };
const PIZZA = { id: 1, nombre: 'Pizza', emoji: '🍕', imagenUrl: null, categoria: 'Pizzas', variantes: [{ id: 10, nombre: 'Personal', precio: 15000 }], ingredientes: ['Queso'], salsas: [], extras: [] };
const CONFIG = {
  config: { n: 'Alcipizza', w1: 'Hola', w2: 'x', w3: '', w4: 'Gracias', tel: '3001112233', mesas: 4, h: [], logo: null, bg: null },
  pagos: [{ codigo: 'ef', nombre: 'Efectivo', numero: '', activo: true }], abierto: true, suscripcionActiva: true,
};
const COMBO = { id: 5, nombre: 'Combo Duo', descripcion: null, precio: 17000, precioNormal: 19000, ahorro: 2000, fechaLimite: null, mediaUrl: null, mediaTipo: null,
  componentes: [{ platoId: 1, varianteId: 10, nombre: 'Pizza', variante: 'Personal', cantidad: 2 }] };

describe('MeseraPage · combos', () => {
  it('agrega un combo al pedido y lo envía como comboId a la mesa', async () => {
    let cuerpo;
    mockApi({
      'GET /api/menu': [PIZZA], 'GET /api/public/config': CONFIG, 'GET /api/pedidos': [], 'GET /api/auth/csrf': { csrfToken: 't' },
      'GET /api/public/combos': [COMBO], 'GET /api/public/carrusel': { activo: false, items: [] },
      'POST /api/pedidos': b => { cuerpo = b; return { status: 201, body: { pedido: { id: 9, creadoEn: '2026-11-23T20:00:00.000Z', origen: 'mesera', mesera: { id: 3, nombre: 'Ana' }, destino: 'Mesa 2', total: 17000, estado: 'nuevo', pagoEstado: 'pendiente', items: [] } } }; },
    });
    renderWith(<Routes><Route path="/mesera/*" element={<MeseraPage />} /></Routes>, { route: '/mesera', user: ANA });
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Personalizar combo' }));
    await u.click(within(document.querySelector('.md')).getByRole('button', { name: 'Agregar combo' }));
    const tk = within(document.querySelector('aside.tk'));
    expect(tk.getByText(/2× Pizza \(Personal\)/)).toBeInTheDocument();
    await u.selectOptions(tk.getByLabelText('Destino'), 'Mesa 2');
    await u.click(tk.getByRole('button', { name: 'Enviar pedido' }));
    await u.click(within(document.querySelector('.md')).getByRole('button', { name: '✅ Confirmar y enviar' }));
    await screen.findByText('PEDIDO #9');
    expect(cuerpo).toEqual({ destino: 'Mesa 2', mesa: 2, items: [{ comboId: 5, cantidad: 1, nota: '', componentes: [{ platoId: 1, varianteId: 10, sin: [], salsas: [] }] }] });
  });
});
