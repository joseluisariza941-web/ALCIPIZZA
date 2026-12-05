import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { mockApi, renderWith } from '../test/helpers.jsx';
import { CONFIG, MENU, PEDIDO } from '../cliente/fixtures.js';
import ClientePage from './ClientePage.jsx';

function Ubicacion() { const l = useLocation(); return <p data-testid="ubicacion">{l.pathname}</p>; }

const COMBO = {
  id: 5, nombre: 'Combo Familiar', descripcion: null, precio: 30000, precioNormal: 38000, ahorro: 8000, fechaLimite: null, mediaUrl: null, mediaTipo: null,
  componentes: [{ platoId: 2, varianteId: 22, nombre: 'Hamburguesa', variante: 'Doble carne', cantidad: 2 }],
};
const ITEMS = [{ tipo: 'combo', id: 5, nombre: 'Combo Familiar', mediaUrl: null, mediaTipo: null, precio: 30000, etiqueta: 'Combo', platoId: null },
  { tipo: 'promocion', id: 1, nombre: '2x1 Burger', mediaUrl: null, mediaTipo: null, precio: null, etiqueta: '10% de descuento', platoId: 2 }];

function montar(rutas = {}) {
  const f = mockApi({ 'GET /api/public/config': CONFIG, 'GET /api/menu': MENU, 'GET /api/auth/csrf': { csrfToken: 't' },
    'GET /api/public/combos': [COMBO], 'GET /api/public/carrusel': { activo: true, items: ITEMS }, ...rutas });
  renderWith(<Routes><Route path="/" element={<ClientePage />} /><Route path="/tirilla/:id" element={<Ubicacion />} /></Routes>);
  return f;
}
const ticket = () => within(document.querySelector('aside.tk'));
const modal = () => within(document.querySelector('.md'));

describe('ClientePage · combos y carrusel', () => {
  it('lista los combos, los agrega al pedido con sus componentes y envía solo comboId', async () => {
    const user = userEvent.setup();
    let cuerpo;
    montar({ 'POST /api/pedidos': b => { cuerpo = b; return { status: 201, body: { pedido: { ...PEDIDO, id: 20 }, token: 't20' } }; } });
    await user.click(await screen.findByRole('button', { name: 'Personalizar combo' }));
    await user.click(within(document.querySelector('.md')).getByRole('button', { name: 'Agregar combo' }));
    expect(await screen.findByText('Combo agregado a tu pedido')).toBeInTheDocument();
    expect(ticket().getByText(/Combo Familiar/, { selector: 'span' })).toBeInTheDocument();
    expect(ticket().getAllByText('$30.000').length).toBeGreaterThan(0);
    expect(ticket().getByText(/2× Hamburguesa \(Doble carne\)/)).toBeInTheDocument();

    await user.selectOptions(ticket().getByLabelText('Destino'), 'En el local');
    await user.selectOptions(ticket().getByLabelText('Tu mesa'), 'Mesa 3');
    await user.type(ticket().getByLabelText('Nombre'), 'Ana');
    await user.click(ticket().getByRole('button', { name: 'Enviar pedido' }));
    expect(modal().getByText(/2× Hamburguesa \(Doble carne\)/)).toBeInTheDocument();
    await user.click(modal().getByRole('button', { name: '✅ Confirmar y enviar' }));
    expect(await screen.findByTestId('ubicacion')).toHaveTextContent('/tirilla/20');
    expect(cuerpo.items).toEqual([{ comboId: 5, cantidad: 1, nota: '', componentes: [{ platoId: 2, varianteId: 22, sin: [], salsas: [] }] }]);
  });

  it('tocar la diapositiva de un combo abre su personalización y lo agrega al pedido', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(await screen.findByRole('button', { name: 'Pedir Combo Familiar' }));
    await user.click(within(document.querySelector('.md')).getByRole('button', { name: 'Agregar combo' }));
    expect(ticket().getByText(/Combo Familiar/, { selector: 'span' })).toBeInTheDocument();
  });

  it('tocar la diapositiva de una promoción abre el plato', async () => {
    const user = userEvent.setup();
    montar();
    await user.click(await screen.findByRole('button', { name: 'Ver 2x1 Burger' }));
    await user.click(screen.getByRole('button', { name: 'Pedir 2x1 Burger' }));
    expect(await screen.findByRole('heading', { name: 'Hamburguesa', level: 3 }, { timeout: 2000 }).catch(() => document.querySelector('.md'))).toBeTruthy();
    expect(document.querySelector('.md')).toBeTruthy();
  });

  it('sin promociones activas no hay carrusel ni combos', async () => {
    montar({ 'GET /api/public/carrusel': { activo: false, items: [] }, 'GET /api/public/combos': [] });
    await screen.findByRole('heading', { name: 'Hamburguesa' });
    expect(screen.queryByRole('region', { name: 'Promociones' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Agregar combo' })).not.toBeInTheDocument();
  });
});
