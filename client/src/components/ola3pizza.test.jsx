// Ola 3 (cliente y mesera): pizzas combinadas y combos personalizables.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PersonalizarPlato from './PersonalizarPlato.jsx';
import { Personalizar } from '../personal/Menu.jsx';
import PersonalizarCombo from './PersonalizarCombo.jsx';
import PreTicket, { formVacio } from './PreTicket.jsx';
import DetalleItem from './DetalleItem.jsx';
import { ConfigContext, CONFIG_INICIAL } from './ConfigContext.jsx';
import { Ticket } from '../personal/Ticket.jsx';
import { agregarItem, crearItem, itemsDePedido, itemsPedido } from '../cliente/carrito.js';
import { carritoDesdePedido, cuerpoPedido } from '../personal/carrito.js';
import { completarPreparaciones, ingredientesUnion } from '../cliente/pizza.js';
import { textoPizza } from '../cliente/formato.js';
import { textoWhatsApp } from '../personal/whatsapp.js';
import { waLink } from '../cliente/whatsapp.js';
import { pdfRecibo } from '../cliente/pdf.js';

const PIZZAS = {
  tamanos: [{ id: 1, nombre: 'Personal', precio: 22000, porciones: 4 }, { id: 2, nombre: 'Mediana', precio: 37000, porciones: 8 }],
  preparaciones: [{ id: 1, nombre: '1 Completa', sabores: 1 }, { id: 2, nombre: 'Mitad y mitad', sabores: 2 }, { id: 3, nombre: '4 sabores', sabores: 4 }],
  tipos: [
    { platoId: 10, nombre: 'Pizza Mexicana', ingredientes: ['Carne', 'Chorizo', 'Maíz', 'Jalapeño', 'Queso'] },
    { platoId: 11, nombre: 'Pizza Hawaiana', ingredientes: ['Queso', 'Piña', 'Jamón'] },
    { platoId: 12, nombre: 'Pizza Pollo', ingredientes: ['Pollo', 'Queso'] },
    { platoId: 13, nombre: 'Pizza Napolitana', ingredientes: ['Tomate', 'Queso'] },
  ],
};
const MEXICANA = {
  id: 10, nombre: 'Pizza Mexicana', emoji: '🍕', categoria: 'Pizzas', esPizza: true, imagenUrl: '',
  variantes: [{ id: 101, nombre: 'Personal', precio: 22000, pizzaTamanoId: 1 }, { id: 102, nombre: 'Mediana', precio: 37000, pizzaTamanoId: 2 }],
  ingredientes: ['Carne', 'Chorizo', 'Maíz', 'Jalapeño', 'Queso'], salsas: [], extras: [],
};
const modal = () => within(document.querySelector('.md'));

describe('pizza · lógica', () => {
  it('une los ingredientes sin repetir, primero los del primer tipo', () => {
    expect(ingredientesUnion(PIZZAS.tipos, [10, 11])).toEqual(['Carne', 'Chorizo', 'Maíz', 'Jalapeño', 'Queso', 'Piña', 'Jamón']);
  });

  it('textoPizza solo habla de combinadas', () => {
    expect(textoPizza({ preparacion: 'Mitad y mitad', sabores: [{ nombre: 'Pizza Mexicana' }, { nombre: 'Pizza Hawaiana' }] })).toBe('Mitad y mitad: Mexicana / Hawaiana');
    expect(textoPizza({ preparacion: null, sabores: [{ nombre: 'Pizza Mexicana' }] })).toBe('');
  });

  it('completarPreparaciones pone el id por el nombre al editar', () => {
    const l = [{ preparacion: 'Mitad y mitad' }];
    expect(completarPreparaciones(l, PIZZAS.preparaciones)[0].preparacionId).toBe(2);
    expect(completarPreparaciones([{ nombre: 'x' }], PIZZAS.preparaciones)).toHaveLength(1);
  });

  it('dos pizzas con distinta combinación son líneas distintas; iguales se suman', () => {
    const a = crearItem(MEXICANA, { varianteId: 102, preparacion: PIZZAS.preparaciones[1], sabores: [{ platoId: 10, nombre: 'Pizza Mexicana' }, { platoId: 11, nombre: 'Pizza Hawaiana' }] });
    const b = crearItem(MEXICANA, { varianteId: 102, preparacion: PIZZAS.preparaciones[1], sabores: [{ platoId: 10, nombre: 'Pizza Mexicana' }, { platoId: 12, nombre: 'Pizza Pollo' }] });
    expect(agregarItem(agregarItem([], a), b)).toHaveLength(2);
    expect(agregarItem(agregarItem([], a), a)[0].cantidad).toBe(2);
  });

  it('el cuerpo lleva preparacionId y sabores (cliente y mesera); la pizza completa no', () => {
    const a = crearItem(MEXICANA, { varianteId: 102, preparacion: PIZZAS.preparaciones[1], sabores: [{ platoId: 10, nombre: 'Pizza Mexicana' }, { platoId: 11, nombre: 'Pizza Hawaiana' }] });
    expect(itemsPedido([a])[0]).toMatchObject({ platoId: 10, varianteId: 102, preparacionId: 2, sabores: [10, 11] });
    const c = crearItem(MEXICANA, { varianteId: 102, preparacion: PIZZAS.preparaciones[0], sabores: [{ platoId: 10, nombre: 'Pizza Mexicana' }] });
    expect(itemsPedido([c])[0]).not.toHaveProperty('preparacionId');
    expect(cuerpoPedido([{ ...a, extras: [] }], { destino: 'Mesa 1' }).items[0]).toMatchObject({ preparacionId: 2, sabores: [10, 11] });
  });

  it('al editar se conservan preparación y sabores', () => {
    const it = { platoId: 10, varianteId: 102, nombre: 'Pizza Mexicana / Pizza Hawaiana', emoji: '🍕', variante: 'Mediana', precioUnitario: 37000, cantidad: 1,
      preparacion: 'Mitad y mitad', sabores: [{ platoId: 10, nombre: 'Pizza Mexicana', fraccion: 0.5 }, { platoId: 11, nombre: 'Pizza Hawaiana', fraccion: 0.5 }] };
    const cli = completarPreparaciones(itemsDePedido({ items: [it] }), PIZZAS.preparaciones);
    expect(itemsPedido(cli)[0]).toMatchObject({ preparacionId: 2, sabores: [10, 11] });
    const mes = completarPreparaciones(carritoDesdePedido({ items: [it] }, [MEXICANA]), PIZZAS.preparaciones);
    expect(cuerpoPedido(mes, { destino: 'Mesa 1' }).items[0]).toMatchObject({ preparacionId: 2, sabores: [10, 11] });
  });
});

describe.each([['cliente', PersonalizarPlato], ['mesera', Personalizar]])('pizza · modal %s', (_n, Modal) => {
  const abrir = (onAgregar = vi.fn()) => { render(<Modal plato={MEXICANA} pizzas={PIZZAS} onAgregar={onAgregar} onCerrar={() => {}} />); return onAgregar; };

  it('1 Completa por defecto: sin combinación, sin salsas, con porciones y precio del tamaño', async () => {
    const onAgregar = abrir();
    expect(modal().getByRole('button', { name: '1 Completa' })).toHaveAttribute('aria-pressed', 'true');
    expect(modal().queryByText(/Elige tu combinación/)).not.toBeInTheDocument();
    expect(modal().queryByText(/Salsas/)).not.toBeInTheDocument();
    expect(modal().getByRole('button', { name: /Mediana · \$37\.000 · 8 porciones/ })).toBeInTheDocument();
    await userEvent.click(modal().getByRole('button', { name: /Mediana/ }));
    await userEvent.click(modal().getByRole('button', { name: 'Agregar' }));
    const it = onAgregar.mock.calls[0][0];
    expect(it).toMatchObject({ platoId: 10, varianteId: 102, precio: 37000 });
    expect(it.preparacionId).toBeUndefined();
  });

  it('Mitad y mitad: elige exactamente 2, une ingredientes y envía la combinación', async () => {
    const u = userEvent.setup();
    const onAgregar = abrir();
    await u.click(modal().getByRole('button', { name: 'Mitad y mitad' }));
    expect(modal().getByText(/Elige tu combinación/)).toBeInTheDocument();
    expect(modal().getByRole('button', { name: 'Agregar' })).toBeDisabled();
    expect(modal().getByRole('button', { name: 'Pizza Mexicana' })).toHaveAttribute('aria-pressed', 'true');
    await u.click(modal().getByRole('button', { name: 'Pizza Hawaiana' }));
    // Con 2 marcados los demás quedan deshabilitados.
    expect(modal().getByRole('button', { name: 'Pizza Pollo' })).toBeDisabled();
    expect(modal().getByRole('button', { name: 'Agregar' })).toBeEnabled();
    const ig = [...document.querySelectorAll('.chip.ig')].map(b => b.textContent);
    expect(ig).toEqual(['Carne', 'Chorizo', 'Maíz', 'Jalapeño', 'Queso', 'Piña', 'Jamón']);
    await u.click(modal().getByRole('button', { name: 'Piña' }));
    await u.click(modal().getByRole('button', { name: 'Agregar' }));
    expect(onAgregar.mock.calls[0][0]).toMatchObject({
      platoId: 10, preparacionId: 2, preparacion: 'Mitad y mitad', sin: ['Piña'], salsas: [],
      sabores: [{ platoId: 10, nombre: 'Pizza Mexicana' }, { platoId: 11, nombre: 'Pizza Hawaiana' }],
    });
  });

  it('4 sabores pide completar los 4; volver a 1 Completa oculta la combinación', async () => {
    const u = userEvent.setup();
    abrir();
    await u.click(modal().getByRole('button', { name: '4 sabores' }));
    await u.click(modal().getByRole('button', { name: 'Pizza Hawaiana' }));
    await u.click(modal().getByRole('button', { name: 'Pizza Pollo' }));
    expect(modal().getByRole('button', { name: 'Agregar' })).toBeDisabled();
    await u.click(modal().getByRole('button', { name: 'Pizza Napolitana' }));
    expect(modal().getByRole('button', { name: 'Agregar' })).toBeEnabled();
    await u.click(modal().getByRole('button', { name: '1 Completa' }));
    expect(modal().queryByText(/Elige tu combinación/)).not.toBeInTheDocument();
  });
});

describe('pizza · se muestra', () => {
  const ped = {
    id: 7, creadoEn: '2026-12-04T20:00:00Z', destino: 'Mesa 2', mesa: 2, total: 37000, estado: 'nuevo', pagoEstado: 'pendiente', metodoPago: { nombre: 'Efectivo' },
    items: [{ id: 1, platoId: 10, emoji: '🍕', nombre: 'Pizza Mexicana / Pizza Hawaiana', variante: 'Mediana', precioUnitario: 37000, cantidad: 1, sin: ['Piña'], extras: [], salsas: [],
      preparacion: 'Mitad y mitad', sabores: [{ platoId: 10, nombre: 'Pizza Mexicana', fraccion: 0.5 }, { platoId: 11, nombre: 'Pizza Hawaiana', fraccion: 0.5 }] }],
  };
  const cfg = { n: 'Alcipizza', tel: '3001112233' };

  it('WhatsApp (cliente y mesera) y PDF', () => {
    expect(textoWhatsApp(ped, cfg)).toContain('Mitad y mitad: Mexicana / Hawaiana');
    expect(decodeURIComponent(waLink(ped, cfg))).toContain('Mitad y mitad: Mexicana / Hawaiana');
    expect(new TextDecoder('latin1').decode(pdfRecibo(ped, cfg))).toContain('Mitad y mitad: Mexicana / Hawaiana');
  });

  it('pre-ticket del cliente y ticket de la mesera', () => {
    const item = { ...crearItem(MEXICANA, { varianteId: 102, preparacion: PIZZAS.preparaciones[1], sabores: [{ platoId: 10, nombre: 'Pizza Mexicana' }, { platoId: 11, nombre: 'Pizza Hawaiana' }] }), extrasNombres: [] };
    const { unmount } = render(
      <ConfigContext.Provider value={{ ...CONFIG_INICIAL }}>
        <PreTicket items={[item]} onQuitar={() => {}} form={formVacio()} onForm={() => {}} pagos={[]} mesas={4} onEnviar={() => {}} />
      </ConfigContext.Provider>,
    );
    expect(screen.getByText('Mitad y mitad: Mexicana / Hawaiana')).toBeInTheDocument();
    unmount();
    render(<Ticket cart={[{ ...item, extras: [] }]} datos={{ destino: '', cliente: '', direccion: '', telefono: '' }} mesas={4} edit={0} onDatos={() => {}} onQuitar={() => {}} onEnviar={() => {}} onCancelarEdicion={() => {}} />);
    expect(screen.getByText('Mitad y mitad: Mexicana / Hawaiana')).toBeInTheDocument();
  });
});

const COMBO = {
  id: 5, nombre: 'Combo Duo', precio: 30000, mediaUrl: null,
  componentes: [
    { platoId: 2, varianteId: 21, nombre: 'Hamburguesa', variante: 'Sencilla', cantidad: 1, ingredientes: ['Pan', 'Tomate'], salsas: ['Salsa BBQ', 'Ketchup'] },
    { platoId: 3, varianteId: 31, nombre: 'Papas', variante: 'Grande', cantidad: 1, ingredientes: [], salsas: [] },
  ],
};

describe('combo personalizable', () => {
  it('por plato: quitar ingredientes, apagar salsas, comentar y elegir la cantidad', async () => {
    const u = userEvent.setup();
    const onAgregar = vi.fn();
    render(<PersonalizarCombo combo={COMBO} onAgregar={onAgregar} onCerrar={() => {}} />);
    expect(modal().getByRole('button', { name: 'Salsa BBQ' })).toHaveAttribute('aria-pressed', 'true');
    await u.click(modal().getByRole('button', { name: 'Tomate' }));
    await u.click(modal().getByRole('button', { name: 'Salsa BBQ' }));
    await u.type(modal().getByLabelText('Comentario para Hamburguesa'), 'bien asada');
    await u.click(modal().getByRole('button', { name: 'Más' }));
    await u.click(modal().getByRole('button', { name: 'Agregar combo' }));
    const it = onAgregar.mock.calls[0][0];
    expect(it).toMatchObject({ comboId: 5, cantidad: 2 });
    expect(it.componentes[0]).toMatchObject({ platoId: 2, varianteId: 21, sin: ['Tomate'], salsas: ['Ketchup'], salsasQuitadas: ['Salsa BBQ'], nota: 'bien asada' });
    expect(itemsPedido([it])[0]).toEqual({
      comboId: 5, cantidad: 2, nota: '',
      componentes: [{ platoId: 2, varianteId: 21, sin: ['Tomate'], salsas: ['Ketchup'], nota: 'bien asada' }, { platoId: 3, varianteId: 31, sin: [], salsas: [] }],
    });
    expect(cuerpoPedido([it], { destino: 'Mesa 1' }).items[0].componentes).toHaveLength(2);
  });

  it('se muestra bajo cada plato: Sin Tomate, Sin Salsa BBQ. y la nota', () => {
    const it = { ...COMBO, comboId: 5 };
    const componentes = [{ nombre: 'Hamburguesa', variante: 'Sencilla', cantidad: 1, sin: ['Tomate'], salsas: ['Ketchup'], salsasQuitadas: ['Salsa BBQ'], nota: 'bien asada' }];
    render(<DetalleItem componentes={componentes} />);
    expect(screen.getByText('1× Hamburguesa (Sencilla)')).toBeInTheDocument();
    expect(screen.getByText('↳ Sin Tomate')).toBeInTheDocument();
    expect(screen.getByText('↳ Sin Salsa BBQ.')).toBeInTheDocument();
    expect(screen.getByText('↳ “bien asada”')).toBeInTheDocument();
    expect(it.nombre).toBe('Combo Duo');
    const ped = { id: 1, creadoEn: '2026-12-04T20:00:00Z', destino: 'Mesa 1', total: 30000, pagoEstado: 'pendiente', items: [{ comboId: 5, nombre: 'Combo Duo', variante: 'Combo', precioUnitario: 30000, cantidad: 1, componentes }] };
    expect(textoWhatsApp(ped, { n: 'A', tel: '1' })).toContain('1× Hamburguesa (Sencilla) (Sin Tomate; Sin Salsa BBQ.; “bien asada”)');
    expect(new TextDecoder('latin1').decode(pdfRecibo(ped, { n: 'A' }))).toContain('Sin Tomate');
  });

  it('al editar un pedido conserva la personalización de cada plato', () => {
    const it = { comboId: 5, nombre: 'Combo Duo', precioUnitario: 30000, cantidad: 1,
      componentes: [{ platoId: 2, varianteId: 21, nombre: 'Hamburguesa', variante: 'Sencilla', cantidad: 1, sin: ['Tomate'], salsas: ['Ketchup'], nota: 'x' }] };
    expect(itemsPedido(itemsDePedido({ items: [it] }))[0].componentes).toEqual([{ platoId: 2, varianteId: 21, sin: ['Tomate'], salsas: ['Ketchup'], nota: 'x' }]);
  });
});
