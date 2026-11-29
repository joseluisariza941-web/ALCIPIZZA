import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { mockApi, renderWith } from '../test/helpers.jsx';
import { CONFIG, MENU } from '../cliente/fixtures.js';
import ClientePage from './ClientePage.jsx';
import MeseraPage from './MeseraPage.jsx';

const ticket = () => within(document.querySelector('aside.tk'));
const modal = () => within(document.querySelector('.md'));

function montarCliente(cfg = {}, conf = {}, rutas = {}) {
  const f = mockApi({
    'GET /api/public/config': { ...CONFIG, ...cfg, config: { ...CONFIG.config, ...conf } },
    'GET /api/menu': MENU, 'GET /api/auth/csrf': { csrfToken: 't' }, ...rutas,
  });
  renderWith(<Routes><Route path="/" element={<ClientePage />} /></Routes>);
  return f;
}

async function agregarHamburguesa(user) {
  const card = (await screen.findByRole('heading', { name: 'Hamburguesa' })).closest('.card');
  await user.click(within(card).getByRole('button', { name: 'Elegir y personalizar' }));
  await user.click(modal().getByRole('button', { name: 'Agregar' }));
}

describe('ClientePage · pedidos por la web apagados', () => {
  it('muestra el aviso y no deja enviar', async () => {
    montarCliente({}, { pedidosWebActivos: false });
    expect(await screen.findByText(/Por ahora no recibimos pedidos por la web/)).toBeInTheDocument();
    expect(ticket().queryByRole('button', { name: 'Enviar pedido' })).not.toBeInTheDocument();
  });

  it('activos por defecto: aparece el botón de enviar', async () => {
    montarCliente();
    await screen.findByRole('heading', { name: 'Hamburguesa' });
    expect(ticket().getByRole('button', { name: 'Enviar pedido' })).toBeInTheDocument();
  });
});

describe('ClientePage · domicilio mínimo', () => {
  it('con Domicilio y subtotal menor al mínimo muestra el aviso y bloquea el envío', async () => {
    const user = userEvent.setup();
    montarCliente({}, { domicilioMinimo: 30000 });
    await agregarHamburguesa(user);
    await user.selectOptions(ticket().getByLabelText('Destino'), 'Domicilio');
    expect(ticket().getAllByText(/Domicilios a partir de \$\s?30\.000/).length).toBeGreaterThan(0);
    expect(ticket().getByRole('button', { name: 'Enviar pedido' })).toBeDisabled();
  });

  it('si el mínimo es 0 no bloquea', async () => {
    const user = userEvent.setup();
    montarCliente({}, { domicilioMinimo: 0 });
    await agregarHamburguesa(user);
    await user.selectOptions(ticket().getByLabelText('Destino'), 'Domicilio');
    expect(ticket().getByRole('button', { name: 'Enviar pedido' })).toBeEnabled();
  });

  it('el pie de la página muestra las redes por defecto', async () => {
    montarCliente();
    expect(await screen.findByRole('link', { name: 'Instagram de Alcipizza' })).toHaveAttribute('href', 'https://www.instagram.com/alci.pizza/');
    expect(screen.getByRole('link', { name: 'Dejar reseña de Alcipizza en Google' })).toBeInTheDocument();
  });
});

const ANA = { id: 3, usuario: 'ana', nombre: 'Ana', rol: 'mesera', activo: true, debeCambiarClave: false };

function montarMesera(pagos) {
  mockApi({
    'GET /api/menu': [], 'GET /api/pedidos': [], 'GET /api/auth/csrf': { csrfToken: 't' },
    'GET /api/public/config': {
      config: { n: 'Alcipizza', w1: '', w2: '', w3: '', w4: '', tel: '3001112233', mesas: 4, h: [], logo: null, bg: null, domicilioMinimo: 20000 },
      pagos, abierto: true, suscripcionActiva: true,
    },
  });
  renderWith(<Routes><Route path="/mesera/*" element={<MeseraPage />} /><Route path="/" element={<div>inicio</div>} /></Routes>, { route: '/mesera', user: ANA });
  return userEvent.setup();
}

describe('MeseraPage · QR de Pago', () => {
  it('la pestaña lista los QR de los métodos de pago', async () => {
    const u = montarMesera([
      { codigo: 'ef', nombre: 'Efectivo', numero: '', activo: true, qrUrl: null },
      { codigo: 'nq', nombre: 'Nequi', numero: '3009998877', activo: true, qrUrl: 'data:image/png;base64,AA' },
    ]);
    await u.click(await screen.findByRole('button', { name: 'QR de Pago' }));
    expect(await screen.findByAltText('QR de pago Nequi')).toBeInTheDocument();
    expect(screen.queryByAltText('QR de pago Efectivo')).not.toBeInTheDocument();
  });

  it('sin QR muestra el mensaje vacío', async () => {
    const u = montarMesera([{ codigo: 'ef', nombre: 'Efectivo', numero: '', activo: true, qrUrl: null }]);
    await u.click(await screen.findByRole('button', { name: 'QR de Pago' }));
    expect(screen.getByText(/Aún no hay códigos QR de pago/)).toBeInTheDocument();
  });

  it('en el nuevo pedido, Domicilio muestra el mínimo configurado', async () => {
    const u = montarMesera([]);
    const sel = await screen.findByLabelText('Destino');
    await waitFor(() => expect(within(sel).getByRole('option', { name: 'Domicilio' })).toBeInTheDocument());
    await u.selectOptions(sel, 'Domicilio');
    expect(await screen.findByText(/Domicilios a partir de \$\s?20\.000/)).toBeInTheDocument();
  });
});
