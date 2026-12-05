// Ola 5 (cliente y mesera): cantidad, bebidas por tipo y pago mixto.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PersonalizarPlato from './PersonalizarPlato.jsx';
import { Personalizar, Menu } from '../personal/Menu.jsx';
import MenuPlatos from './MenuPlatos.jsx';
import PersonalizarCombo from './PersonalizarCombo.jsx';
import PreTicket, { formVacio } from './PreTicket.jsx';
import Recibo from './Recibo.jsx';
import { ConfigContext, CONFIG_INICIAL } from './ConfigContext.jsx';
import { Ticket, Confirmar } from '../personal/Ticket.jsx';
import { Recibo as ReciboMesera } from '../personal/Historial.jsx';
import CobroModal, { resumenPagos } from '../personal/CobroModal.jsx';
import { agregarItem, crearItem, itemDeCombo, itemsDePedido, itemsPedido, totalCarrito } from '../cliente/carrito.js';
import { cuerpoPedido, carritoDesdePedido, itemDesdeSeleccion, totalCarrito as totalMesera } from '../personal/carrito.js';
import { waLink } from '../cliente/whatsapp.js';
import { textoWhatsApp } from '../personal/whatsapp.js';
import { pdfRecibo } from '../cliente/pdf.js';
import { mockApi } from '../test/helpers.jsx';

const COCA = {
  id: 9, nombre: 'Coca-Cola', emoji: '🥤', imagenUrl: '', categoria: 'Bebidas', ingredientes: [], salsas: [], extras: [],
  tipoBebida: { id: 3, nombre: 'Coca-Cola', mediaUrl: '/media/coca.gif', mediaTipo: 'imagen' },
  variantes: [{ id: 91, nombre: '400 ml', precio: 3000 }, { id: 92, nombre: '1.5 L', precio: 7000 }],
};
const HAMB = {
  id: 2, nombre: 'Hamburguesa Clásica', emoji: '🍔', categoria: 'Hamburguesas', variantes: [{ id: 21, nombre: 'Sencilla', precio: 14000 }],
  ingredientes: ['Pan'], salsas: ['Ketchup'], extras: [],
};
const modal = () => within(screen.getByRole('dialog'));

describe('Contador de cantidad', () => {
  it('cliente: sube y baja la cantidad (mín. 1, máx. 50) y la lleva al ítem', async () => {
    const onAgregar = vi.fn();
    render(<PersonalizarPlato plato={HAMB} onAgregar={onAgregar} onCerrar={() => {}} />);
    const u = userEvent.setup();
    const g = screen.getByRole('group', { name: 'Cantidad' });
    expect(within(g).getByRole('button', { name: 'Menos' })).toBeDisabled();
    await u.click(within(g).getByRole('button', { name: 'Más' }));
    await u.click(within(g).getByRole('button', { name: 'Más' }));
    expect(within(g).getByLabelText('Cantidad elegida')).toHaveTextContent('3');
    await u.click(screen.getByRole('button', { name: 'Agregar' }));
    expect(onAgregar.mock.calls[0][0]).toMatchObject({ platoId: 2, cantidad: 3, precio: 14000 });
  });

  it('no pasa de 50', async () => {
    render(<PersonalizarPlato plato={HAMB} onAgregar={() => {}} onCerrar={() => {}} />);
    const u = userEvent.setup();
    const mas = screen.getByRole('button', { name: 'Más' });
    for (let i = 0; i < 60 && !mas.disabled; i++) await u.click(mas);
    expect(mas).toBeDisabled();
    expect(screen.getByLabelText('Cantidad elegida')).toHaveTextContent('50');
  });

  it('mesera: el contador también llega al ítem', async () => {
    const onAgregar = vi.fn();
    render(<Personalizar plato={{ ...HAMB, imagenUrl: null }} onAgregar={onAgregar} onCerrar={() => {}} />);
    const u = userEvent.setup();
    await u.click(modal().getByRole('button', { name: 'Más' }));
    await u.click(modal().getByRole('button', { name: 'Agregar' }));
    expect(onAgregar.mock.calls[0][0]).toMatchObject({ platoId: 2, cantidad: 2 });
  });

  it('combo: contador en la ventana del combo y se envía la cantidad', async () => {
    const onAgregar = vi.fn();
    const combo = { id: 5, nombre: 'Combo Familiar', precio: 30000, componentes: [] };
    render(<PersonalizarCombo combo={combo} onAgregar={onAgregar} onCerrar={() => {}} />);
    const u = userEvent.setup();
    await u.click(screen.getByRole('button', { name: 'Más' }));
    await u.click(screen.getByRole('button', { name: 'Agregar combo' }));
    expect(onAgregar).toHaveBeenCalledWith(expect.objectContaining({ comboId: 5, cantidad: 2 }));
  });
});

describe('Carrito con cantidad', () => {
  it('el total y el cuerpo multiplican por cantidad; misma línea suma cantidades', () => {
    const a = crearItem(HAMB, { varianteId: 21, salsas: ['Ketchup'], cantidad: 2 });
    let l = agregarItem([], a);
    l = agregarItem(l, crearItem(HAMB, { varianteId: 21, salsas: ['Ketchup'], cantidad: 1 }));
    expect(l).toHaveLength(1);
    expect(l[0].cantidad).toBe(3);
    expect(totalCarrito(l)).toBe(42000);
    l = agregarItem(l, crearItem(HAMB, { varianteId: 21, salsas: ['Ketchup'], sin: ['Pan'], cantidad: 1 }));
    expect(l).toHaveLength(2);
    expect(itemsPedido(l)[0].cantidad).toBe(3);
  });

  it('un combo con cantidad se suma y se envía', () => {
    const l = agregarItem(agregarItem([], itemDeCombo({ id: 5, nombre: 'C', precio: 1000 }, 2)), itemDeCombo({ id: 5, nombre: 'C', precio: 1000 }, 1));
    expect(l).toEqual([expect.objectContaining({ comboId: 5, cantidad: 3 })]);
    expect(itemsPedido(l)).toEqual([{ comboId: 5, cantidad: 3, nota: '' }]);
    expect(totalCarrito(l)).toBe(3000);
  });

  it('el tope de una línea es 50', () => {
    const it = crearItem(HAMB, { varianteId: 21, cantidad: 40 });
    expect(agregarItem([it], crearItem(HAMB, { varianteId: 21, cantidad: 30 }))[0].cantidad).toBe(50);
  });

  it('al editar se conserva la cantidad (cliente y mesera)', () => {
    const pedido = { items: [{ platoId: 2, varianteId: 21, nombre: 'Hamburguesa Clásica', variante: 'Sencilla', precioUnitario: 14000, cantidad: 4, extras: [], salsas: [], sin: [], nota: '' }] };
    expect(itemsDePedido(pedido)[0]).toMatchObject({ cantidad: 4, precio: 14000 });
    const c = carritoDesdePedido(pedido, [HAMB]);
    expect(c[0].cantidad).toBe(4);
    expect(cuerpoPedido(c, { destino: 'Mesa 1' }).items[0].cantidad).toBe(4);
    expect(totalMesera(c)).toBe(56000);
  });

  it('mesera: itemDesdeSeleccion lleva la cantidad', () => {
    expect(itemDesdeSeleccion(HAMB, { varianteId: 21, extras: [], sin: [], salsas: [], nota: '', cantidad: 3 })).toMatchObject({ cantidad: 3 });
  });
});

describe('Cantidad en pantallas y tirillas', () => {
  const items = [{ platoId: 2, varianteId: 21, emoji: '🍔', nombre: 'Hamburguesa Clásica', variante: 'Sencilla', precio: 14000, cantidad: 2, extras: [], extrasNombres: [], sin: [], salsas: [], nota: '' }];

  it('pre-ticket del cliente: "2 × plato" y subtotal de la línea', () => {
    render(<PreTicket items={items} onQuitar={() => {}} form={formVacio('Domicilio', 'ef')} onForm={() => {}} pagos={[{ codigo: 'ef', nombre: 'Efectivo' }]} mesas={4} onEnviar={() => {}} />);
    expect(screen.getByText(/2 × Hamburguesa Clásica/)).toBeInTheDocument();
    expect(screen.getAllByText('$28.000').length).toBeGreaterThanOrEqual(2);
  });

  it('pre-ticket y confirmación de la mesera', () => {
    const cart = [{ ...items[0], extras: [] }];
    render(<Ticket cart={cart} datos={{ destino: '', cliente: '', direccion: '', telefono: '' }} mesas={2} edit={0} onDatos={() => {}} onQuitar={() => {}} onEnviar={() => {}} onCancelarEdicion={() => {}} />);
    expect(screen.getByText(/2 × Hamburguesa Clásica/)).toBeInTheDocument();
    expect(screen.getAllByText('$28.000')).toHaveLength(2);
  });

  it('confirmación de la mesera muestra cantidad', () => {
    render(<Confirmar cart={[{ ...items[0], extras: [] }]} datos={{ destino: 'Mesa 1' }} enviando={false} onConfirmar={() => {}} onVolver={() => {}} />);
    expect(modal().getByText(/2 × Hamburguesa Clásica/)).toBeInTheDocument();
  });

  const pedido = {
    id: 7, creadoEn: '2026-12-04T15:00:00Z', destino: 'Mesa 1', mesa: 1, total: 28000, estado: 'nuevo', pagoEstado: 'pagado',
    metodoPago: { codigo: 'nq', nombre: 'Nequi' },
    pagos: [{ metodoPago: { codigo: 'nq', nombre: 'Nequi' }, monto: 10000 }, { metodoPago: { codigo: 'ef', nombre: 'Efectivo' }, monto: 18000 }],
    items: [{ id: 1, emoji: '🍔', nombre: 'Hamburguesa Clásica', variante: 'Sencilla', precioUnitario: 14000, cantidad: 2, extras: [], salsas: [], sin: [], nota: '' }],
  };

  it('recibo del cliente y de la mesera: cantidad, subtotal y pago mixto', () => {
    const { unmount } = render(<ConfigContext.Provider value={{ config: CONFIG_INICIAL, pagos: [], abierto: null, suscripcionActiva: true, promociones: [], puntos: { activo: false }, cargado: true, recargar: async () => {} }}>
      <Recibo pedido={pedido} onCerrar={() => {}} /></ConfigContext.Provider>);
    expect(screen.getByText(/2 × Hamburguesa Clásica/)).toBeInTheDocument();
    expect(screen.getAllByText('$28.000').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Pagado con Nequi \$10\.000 \+ Efectivo \$18\.000/)).toBeInTheDocument();
    unmount();
    render(<ReciboMesera o={pedido} config={{ n: 'X', tel: '300', w4: '', w2: '' }} pagos={[]} onCerrar={() => {}} />);
    expect(modal().getByText(/2 × Hamburguesa Clásica/)).toBeInTheDocument();
  });

  it('WhatsApp y PDF muestran cantidad y subtotal', () => {
    const texto = decodeURIComponent(waLink(pedido, { n: 'X', tel: '300' }).split('text=')[1]);
    expect(texto).toContain('• 2 × Hamburguesa Clásica (Sencilla) $28.000');
    expect(textoWhatsApp(pedido, { n: 'X', tel: '300' })).toContain('• 2 × Hamburguesa Clásica (Sencilla) $28.000');
    const pdf = new TextDecoder('latin1').decode(pdfRecibo(pedido, { n: 'X' }));
    expect(pdf).toContain('2 × Hamburguesa');
  });
});

describe('Bebidas por tipo en la portada', () => {
  it('cliente: la categoría Bebidas muestra los tipos con su multimedia; sin "Lleva" ni salsas', async () => {
    const onElegir = vi.fn();
    render(<MenuPlatos platos={[HAMB, COCA]} onElegir={onElegir} />);
    const u = userEvent.setup();
    await u.click(screen.getByRole('button', { name: 'Bebidas' }));
    const card = screen.getByRole('heading', { name: 'Coca-Cola' }).closest('.card');
    expect(within(card).getByAltText('Coca-Cola')).toHaveAttribute('src', '/media/coca.gif');
    expect(within(card).queryByText('Lleva')).not.toBeInTheDocument();
    expect(within(card).getByText('desde $3.000')).toBeInTheDocument();
    await u.click(within(card).getByRole('button', { name: 'Elegir tamaño' }));
    expect(onElegir).toHaveBeenCalledWith(COCA);
  });

  it('mesera: lo mismo y el modal elige tamaño y cantidad', async () => {
    const onAgregar = vi.fn();
    const { unmount } = render(<Menu platos={[{ ...COCA }]} onElegir={() => {}} />);
    expect(screen.getByAltText('Coca-Cola')).toHaveAttribute('src', '/media/coca.gif');
    unmount();
    render(<Personalizar plato={COCA} onAgregar={onAgregar} onCerrar={() => {}} />);
    const u = userEvent.setup();
    expect(modal().getByRole('button', { name: /1\.5 L · \$7\.000/ })).toBeInTheDocument();
    expect(modal().queryByText(/Toca lo que quieras quitar/)).not.toBeInTheDocument();
    await u.click(modal().getByRole('button', { name: /1\.5 L/ }));
    await u.click(modal().getByRole('button', { name: 'Más' }));
    await u.click(modal().getByRole('button', { name: 'Agregar' }));
    expect(onAgregar.mock.calls[0][0]).toMatchObject({ platoId: 9, varianteId: 92, cantidad: 2, precio: 7000 });
  });
});

describe('CobroModal · pago mixto', () => {
  const pagos = [
    { codigo: 'ef', nombre: 'Efectivo' },
    { codigo: 'nq', nombre: 'Nequi', numero: '3001112222', qrUrl: 'data:image/png;base64,AA' },
    { codigo: 'dv', nombre: 'Daviplata', numero: '3002223333', qrUrl: 'data:image/png;base64,BB' },
  ];
  const montar = () => {
    const f = mockApi({ 'GET /api/auth/csrf': { csrfToken: 't' }, 'POST /api/pedidos/8/pago': { id: 8, total: 47000 } });
    const onCerrar = vi.fn();
    render(<CobroModal o={{ id: 8, total: 47000 }} pagos={pagos} puntos={{ activo: false, puntosCanje: 100, descuentoCanje: 1000 }} onCerrar={onCerrar} />);
    return { f, onCerrar, u: userEvent.setup() };
  };
  const llamada = f => f.mock.calls.find(([u, o]) => u === '/api/pedidos/8/pago' && o?.method === 'POST');

  it('resumenPagos: un método = total; varios deben sumar el total', () => {
    expect(resumenPagos(47000, ['ef'], {})).toMatchObject({ ok: true, pagos: [{ metodo: 'ef', monto: 47000 }] });
    expect(resumenPagos(47000, ['ef', 'nq'], { ef: '17000', nq: '30000' }).ok).toBe(true);
    expect(resumenPagos(47000, ['ef', 'nq'], { ef: '10000', nq: '30000' })).toMatchObject({ ok: false, diferencia: -7000 });
    expect(resumenPagos(47000, ['ef', 'nq'], { ef: '20000', nq: '30000' })).toMatchObject({ ok: false, diferencia: 3000 });
    expect(resumenPagos(47000, ['ef', 'nq'], { ef: '47000', nq: '0' }).ok).toBe(false);
  });

  it('con un solo método (en mixto) el monto es el total y se muestra su QR', async () => {
    const { f, u } = montar();
    await u.click(modal().getByRole('button', { name: 'Pago mixto (varios métodos)' }));
    expect(modal().getByRole('button', { name: 'Confirmar pago' })).toBeDisabled();
    await u.click(modal().getByRole('button', { name: 'Nequi' }));
    expect(modal().getByAltText('QR de pago Nequi')).toBeInTheDocument();
    expect(modal().queryByLabelText(/Monto/)).not.toBeInTheDocument();
    await u.click(modal().getByRole('button', { name: 'Confirmar pago' }));
    await waitFor(() => expect(llamada(f)).toBeTruthy());
    expect(JSON.parse(llamada(f)[1].body)).toEqual({ pagos: [{ metodo: 'nq', monto: 47000 }] });
  });

  it('con varios métodos pide un monto por cada uno, muestra lo que falta o sobra y solo confirma cuando cuadra', async () => {
    const { f, u, onCerrar } = montar();
    await u.click(modal().getByRole('button', { name: 'Pago mixto (varios métodos)' }));
    await u.click(modal().getByRole('button', { name: 'Nequi' }));
    await u.click(modal().getByRole('button', { name: 'Efectivo' }));
    expect(modal().getByAltText('QR de pago Nequi')).toBeInTheDocument();
    await u.click(modal().getByRole('button', { name: 'Daviplata' }));
    expect(modal().getByAltText('QR de pago Daviplata')).toBeInTheDocument();
    await u.click(modal().getByRole('button', { name: 'Daviplata' }));
    expect(modal().queryByAltText('QR de pago Daviplata')).not.toBeInTheDocument();
    await u.type(modal().getByLabelText('Monto Nequi'), '30000');
    expect(modal().getByRole('status')).toHaveTextContent('Faltan $17.000');
    await u.type(modal().getByLabelText('Monto Efectivo'), '20000');
    expect(modal().getByRole('status')).toHaveTextContent('Sobran $3.000');
    expect(modal().getByRole('button', { name: 'Confirmar pago' })).toBeDisabled();
    await u.clear(modal().getByLabelText('Monto Efectivo'));
    await u.type(modal().getByLabelText('Monto Efectivo'), '17000');
    expect(modal().getByRole('status')).toHaveTextContent('Cuadra');
    await u.click(modal().getByRole('button', { name: 'Confirmar pago' }));
    await waitFor(() => expect(llamada(f)).toBeTruthy());
    expect(JSON.parse(llamada(f)[1].body)).toEqual({ pagos: [{ metodo: 'nq', monto: 30000 }, { metodo: 'ef', monto: 17000 }] });
    await waitFor(() => expect(onCerrar).toHaveBeenCalled());
  });
});
