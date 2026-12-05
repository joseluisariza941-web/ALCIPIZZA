import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockApi } from '../test/helpers.jsx';
import PromoCarrusel from './PromoCarrusel.jsx';
import CombosMenu from './CombosMenu.jsx';

const ITEMS = [
  { tipo: 'combo', id: 5, nombre: 'Combo Familiar', descripcion: null, mediaUrl: '/api/public/medios/combo/5?v=1', mediaTipo: 'video', precio: 30000, etiqueta: 'Combo', platoId: null, fechaLimite: null },
  { tipo: 'promocion', id: 2, nombre: '2x1 Pizzas', descripcion: null, mediaUrl: null, mediaTipo: null, precio: null, etiqueta: '20% de descuento', platoId: 1, fechaLimite: '2026-12-31' },
];

afterEach(() => { vi.useRealTimers(); });

describe('PromoCarrusel', () => {
  it('no pinta nada si las promociones están apagadas', async () => {
    const f = mockApi({ 'GET /api/public/carrusel': { activo: false, items: [] } });
    const { container } = render(<PromoCarrusel onElegir={() => {}} />);
    await vi.waitFor(() => expect(f).toHaveBeenCalled());
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
  });

  it('no pinta nada si no hay diapositivas o falla la red', async () => {
    mockApi({ 'GET /api/public/carrusel': { activo: true, items: [] } });
    const { container, unmount } = render(<PromoCarrusel onElegir={() => {}} />);
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
    unmount();
    mockApi({});
    const r = render(<PromoCarrusel onElegir={() => {}} />);
    await act(async () => {});
    expect(r.container).toBeEmptyDOMElement();
  });

  it('muestra la primera, al tocarla pide ese ítem y los puntos cambian de diapositiva', async () => {
    mockApi({ 'GET /api/public/carrusel': { activo: true, items: ITEMS } });
    const onElegir = vi.fn();
    render(<PromoCarrusel onElegir={onElegir} />);
    const boton = await screen.findByRole('button', { name: 'Pedir Combo Familiar' });
    expect(screen.getByRole('region', { name: 'Promociones' })).toBeInTheDocument();
    expect(document.querySelector('video')).toBeTruthy();
    expect(boton).toHaveTextContent('$30.000');
    await userEvent.click(boton);
    expect(onElegir).toHaveBeenCalledWith(ITEMS[0]);
    await userEvent.click(screen.getByRole('button', { name: 'Ver 2x1 Pizzas' }));
    expect(screen.getByRole('button', { name: 'Pedir 2x1 Pizzas' })).toHaveTextContent('20% de descuento');
  });

  it('rota sola cada 10 segundos y da la vuelta', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockApi({ 'GET /api/public/carrusel': { activo: true, items: ITEMS } });
    render(<PromoCarrusel onElegir={() => {}} />);
    await screen.findByRole('button', { name: 'Pedir Combo Familiar' });
    await act(async () => { vi.advanceTimersByTime(9000); });
    expect(screen.getByRole('button', { name: 'Pedir Combo Familiar' })).toBeInTheDocument();
    await act(async () => { vi.advanceTimersByTime(1500); });
    expect(screen.getByRole('button', { name: 'Pedir 2x1 Pizzas' })).toBeInTheDocument();
    await act(async () => { vi.advanceTimersByTime(10000); });
    expect(screen.getByRole('button', { name: 'Pedir Combo Familiar' })).toBeInTheDocument();
  });

  it('con una sola diapositiva no hay puntos', async () => {
    mockApi({ 'GET /api/public/carrusel': { activo: true, items: [ITEMS[0]] } });
    render(<PromoCarrusel onElegir={() => {}} compacto />);
    await screen.findByRole('button', { name: 'Pedir Combo Familiar' });
    expect(screen.queryByRole('button', { name: /^Ver / })).not.toBeInTheDocument();
    expect(document.querySelector('.pcar.compacto')).toBeTruthy();
  });
});

describe('CombosMenu', () => {
  const combos = [{ id: 5, nombre: 'Combo Familiar', descripcion: 'Para compartir', precio: 30000, precioNormal: 38000, ahorro: 8000, fechaLimite: '2026-12-31',
    mediaUrl: null, mediaTipo: null, componentes: [{ nombre: 'Hamburguesa', variante: 'Doble carne', cantidad: 2 }] }];

  it('no pinta nada sin combos', () => {
    const { container } = render(<CombosMenu combos={[]} onElegir={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('lista componentes, ahorro y fecha, y abre la personalización del combo', async () => {
    const onElegir = vi.fn();
    render(<CombosMenu combos={combos} onElegir={onElegir} />);
    expect(screen.getByText('2× Hamburguesa (Doble carne)')).toBeInTheDocument();
    expect(screen.getByText('Ahorras $8.000')).toBeInTheDocument();
    expect(screen.getByText('Hasta el 2026-12-31')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Personalizar combo' }));
    expect(onElegir).toHaveBeenCalledWith(combos[0]);
  });
});
