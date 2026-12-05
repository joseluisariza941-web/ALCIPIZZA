import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import DetalleItem from './DetalleItem.jsx';
import { DetalleItem as DetalleMesera } from '../personal/componentes.jsx';
import { textoWhatsApp } from '../personal/whatsapp.js';
import { pdfRecibo } from '../cliente/pdf.js';
import { waLink } from '../cliente/whatsapp.js';
import { waLink as waCocina } from '../cocina/util.js';
import Pedidos from '../cocina/Pedidos.jsx';
import AyudantePage from '../pages/AyudantePage.jsx';
import { mockApi, renderWith } from '../test/helpers.jsx';
import { cocinero, config, pedido } from '../cocina/fixtures.js';

// Pedido guardado: la API devuelve `salsasQuitadas` por cada plato del combo.
const componentes = [{ platoId: 2, varianteId: 21, nombre: 'Hamburguesa', variante: 'Sencilla', cantidad: 1, sin: ['Tomate'], salsas: ['Ketchup'], salsasQuitadas: ['Salsa BBQ'], nota: 'bien asada' }];
const combo = { id: 9, platoId: null, comboId: 5, nombre: 'Combo Dúo', emoji: '🎁', variante: 'Combo', precioUnitario: 28000, cantidad: 2, extras: [], salsas: [], sin: [], nota: '', componentes };
const ped = { id: 7, creadoEn: '2026-11-23T20:00:00Z', destino: 'Mesa 1', total: 56000, estado: 'nuevo', pagoEstado: 'pendiente', items: [combo] };
const SIN = 'Sin Salsa BBQ.';

describe('Salsas quitadas por plato del combo (pedido guardado)', () => {
  it('recibo/pre-ticket/cliente: el detalle del plato del combo dice "Sin Salsa BBQ."', () => {
    render(<p><DetalleItem componentes={componentes} /></p>);
    expect(screen.getByText(`↳ Sin Tomate`)).toBeInTheDocument();
    expect(screen.getByText(`↳ ${SIN}`)).toBeInTheDocument();
  });

  it('ticket de mesera lo muestra', () => {
    render(<p><DetalleMesera c={{ componentes }} /></p>);
    expect(screen.getByText(`↳ ${SIN}`)).toBeInTheDocument();
  });

  it('WhatsApp (cliente y mesera), tirilla PDF y texto de cocina lo incluyen', async () => {
    expect(decodeURIComponent(waLink(ped, { n: 'Alci', tel: '3100000000' }))).toContain(SIN);
    expect(textoWhatsApp(ped, { n: 'Alci' })).toContain(SIN);
    expect(decodeURIComponent(waCocina(ped, { n: 'Alci' }))).toContain(SIN);
    expect(Buffer.from(await pdfRecibo(ped, { n: 'Alci' })).toString('latin1')).toContain(SIN);
  });

  it('pedidos de cocina: muestra el plato del combo con sus quitados y la cantidad', async () => {
    mockApi({ 'GET /api/auth/csrf': { csrfToken: 't' }, 'GET /api/config': config, 'GET /api/public/config': { config, pagos: [], abierto: true, suscripcionActiva: true }, 'GET /api/pedidos': [pedido({ items: [combo] })] });
    renderWith(<Pedidos pedidos={[pedido({ items: [combo] })]} recargar={async () => {}} />, { user: cocinero });
    expect(await screen.findByText(`↳ ${SIN}`)).toBeInTheDocument();
    expect(screen.getByText('↳ Sin Tomate')).toBeInTheDocument();
    expect(screen.getByText(/2× 🎁 Combo Dúo/)).toBeInTheDocument();
  });

  it('panel del ayudante: también lo muestra, con cantidad y salsas quitadas de un plato', async () => {
    const plato = { id: 1, platoId: 1, nombre: 'Perro', emoji: '🌭', variante: 'Sencillo', cantidad: 3, extras: [], salsas: ['Ketchup'], salsasQuitadas: ['Mayonesa'], sin: [], nota: '' };
    mockApi({ 'GET /api/auth/csrf': { csrfToken: 't' }, 'GET /api/pedidos': [{ id: 1, creadoEn: '2026-11-23T20:00:00Z', origen: 'web', mesera: null, destino: 'Mesa 1', estado: 'nuevo', items: [combo, plato] }] });
    renderWith(<AyudantePage />, { user: { id: 3, usuario: 'luz', nombre: 'Luz', rol: 'ayudante' } });
    expect(await screen.findByText(`↳ ${SIN}`)).toBeInTheDocument();
    expect(screen.getByText('Sin Mayonesa.')).toBeInTheDocument();
    expect(screen.getByText(/3× 🌭 Perro/)).toBeInTheDocument();
  });
});

describe('Pago mixto: el desglose se ve donde se mostraba el método', () => {
  const mixto = pedido({ estado: 'listo', pagoEstado: 'pagado', metodoPago: { codigo: 'nq', nombre: 'Nequi' },
    pagos: [{ metodoPago: { codigo: 'nq', nombre: 'Nequi' }, monto: 30000 }, { metodoPago: { codigo: 'ef', nombre: 'Efectivo' }, monto: 17000 }] });
  it('tablero y WhatsApp de cocina dicen "Nequi $30.000 + Efectivo $17.000"', async () => {
    mockApi({ 'GET /api/auth/csrf': { csrfToken: 't' }, 'GET /api/config': config, 'GET /api/public/config': { config, pagos: [], abierto: true, suscripcionActiva: true } });
    renderWith(<Pedidos pedidos={[mixto]} recargar={async () => {}} />, { user: cocinero });
    expect(await screen.findByText(/Pagado · Nequi \$30\.000 \+ Efectivo \$17\.000/)).toBeInTheDocument();
    expect(decodeURIComponent(waCocina(mixto, { n: 'Alci', tel: '3100000000' }))).toContain('Pagado con Nequi $30.000 + Efectivo $17.000');
  });
});
