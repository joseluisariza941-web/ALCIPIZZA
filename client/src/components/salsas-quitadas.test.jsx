import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import DetalleItem from './DetalleItem.jsx';
import { DetalleItem as DetalleMesera } from '../personal/componentes.jsx';
import CombosMenu from './CombosMenu.jsx';
import { crearItem, itemsDePedido } from '../cliente/carrito.js';
import { carritoDesdePedido, itemDesdeSeleccion } from '../personal/carrito.js';
import { pdfRecibo } from '../cliente/pdf.js';
import { waLink } from '../cliente/whatsapp.js';

const PLATO = {
  id: 1, nombre: 'Hamburguesa Clásica', emoji: '🍔', categoria: 'Hamburguesas',
  variantes: [{ id: 10, nombre: 'Clásica', precio: 20000 }], extras: [], ingredientes: ['Tomate'],
  salsas: ['Salsa Rosada', 'Salsa BBQ', 'Ketchup'],
};

describe('Salsas quitadas · A3', () => {
  it('DetalleItem (cliente) muestra "Sin Salsa Rosada, Salsa BBQ." junto a los insumos quitados', () => {
    render(<p><DetalleItem sin={['Tomate']} salsas={['Ketchup']} salsasQuitadas={['Salsa Rosada', 'Salsa BBQ']} /></p>);
    expect(screen.getByText('sin Tomate')).toBeInTheDocument();
    expect(screen.getByText('Sin Salsa Rosada, Salsa BBQ.')).toBeInTheDocument();
  });

  it('DetalleItem (mesera) usa salsasQuitadas del ítem', () => {
    render(<p><DetalleMesera c={{ sin: [], salsas: [], salsasQuitadas: ['Ketchup'] }} /></p>);
    expect(screen.getByText('Sin Ketchup.')).toBeInTheDocument();
  });

  it('sin salsas quitadas no pinta la línea', () => {
    render(<p><DetalleItem salsas={['Ketchup']} /></p>);
    expect(screen.queryByText(/^Sin /)).not.toBeInTheDocument();
  });

  it('los ítems del carrito calculan las salsas quitadas (cliente y mesera); "con todo" no quita ninguna', () => {
    expect(crearItem(PLATO, { varianteId: 10, salsas: ['Ketchup'] }).salsasQuitadas).toEqual(['Salsa Rosada', 'Salsa BBQ']);
    expect(crearItem(PLATO, { varianteId: 10, conTodo: true }).salsasQuitadas).toEqual([]);
    const sel = { varianteId: 10, extras: [], sin: [], salsas: ['Salsa BBQ'], nota: '' };
    expect(itemDesdeSeleccion(PLATO, sel).salsasQuitadas).toEqual(['Salsa Rosada', 'Ketchup']);
    expect(itemDesdeSeleccion(PLATO, sel, true).salsasQuitadas).toEqual([]);
  });

  it('al editar un pedido guardado se recalculan desde lo que entrega la API', () => {
    const ped = { items: [{ platoId: 1, varianteId: 10, nombre: 'H', variante: 'Clásica', precioUnitario: 20000, extras: [], salsas: ['Ketchup'], sin: [], salsasQuitadas: ['Salsa Rosada', 'Salsa BBQ'] }] };
    expect(itemsDePedido(ped)[0].salsasQuitadas).toEqual(['Salsa Rosada', 'Salsa BBQ']);
    expect(carritoDesdePedido(ped, [PLATO])[0].salsasQuitadas).toEqual(['Salsa Rosada', 'Salsa BBQ']);
  });

  it('la tirilla en PDF y el texto de WhatsApp incluyen las salsas quitadas', async () => {
    const o = { id: 7, creadoEn: '2026-11-23T20:00:00Z', destino: 'Domicilio', total: 20000, estado: 'nuevo',
      items: [{ nombre: 'H', variante: 'Clásica', precioUnitario: 20000, sin: [], salsas: ['Ketchup'], extras: [], salsasQuitadas: ['Salsa Rosada', 'Salsa BBQ'] }] };
    expect(decodeURIComponent(waLink(o, { n: 'Alci', tel: '3100000000' }))).toContain('Sin Salsa Rosada, Salsa BBQ.');
    expect(Buffer.from(await pdfRecibo(o, { n: 'Alci' })).toString('latin1')).toContain('Sin Salsa Rosada, Salsa BBQ.');
  });
});

describe('Media del combo · A2', () => {
  it('la imagen y el video del combo usan la clase del recuadro de tamaño fijo', () => {
    const combo = { id: 1, nombre: 'Combo', precio: 1, precioNormal: 1, ahorro: 0, componentes: [] };
    const { container } = render(<CombosMenu combos={[{ ...combo, mediaUrl: '/a.gif', mediaTipo: 'imagen' }, { ...combo, id: 2, mediaUrl: '/b.mp4', mediaTipo: 'video' }]} onAgregar={() => {}} />);
    const medios = container.querySelectorAll('.combo img, .combo video');
    expect(medios).toHaveLength(2);
    medios.forEach(m => expect(m).toHaveClass('pim', 'pim-combo'));
  });
});
