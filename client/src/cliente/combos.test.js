import { describe, expect, it } from 'vitest';
import { itemDeCombo, itemsDePedido, itemsPedido, totalCarrito } from './carrito.js';
import { lineasCombo } from './formato.js';
import { cuerpoPedido as cuerpoMesera, carritoDesdePedido } from '../personal/carrito.js';
import { accionCarrusel } from '../components/PromoCarrusel.jsx';
import { MAX_MEDIA, bytesDataUrl, errorMedia, tipoDataUrl, leerMedia } from '../cocina/media.js';
import { aFormCombo, comboBody, comboVacio, errorCombo, precioNormal } from '../cocina/combos.js';

const COMBO = {
  id: 5, nombre: 'Combo Familiar', precio: 30000,
  componentes: [{ nombre: 'Hamburguesa', variante: 'Doble carne', cantidad: 2 }, { nombre: 'Coca-Cola', variante: 'Personal', cantidad: 2 }],
};

describe('combos en el carrito', () => {
  it('itemDeCombo guarda nombre, precio y componentes', () => {
    const it = itemDeCombo(COMBO);
    expect(it).toMatchObject({ comboId: 5, emoji: '🎁', nombre: 'Combo Familiar', variante: 'Combo', precio: 30000, nota: '' });
    expect(it.componentes).toHaveLength(2);
    expect(totalCarrito([it, it])).toBe(60000);
  });

  it('el cuerpo del pedido solo manda comboId y nota (el precio lo calcula el servidor)', () => {
    expect(itemsPedido([{ ...itemDeCombo(COMBO), nota: 'sin hielo' }])).toEqual([{ comboId: 5, cantidad: 1, nota: 'sin hielo' }]);
  });

  it('itemsDePedido reconstruye un combo guardado', () => {
    const [c] = itemsDePedido({ items: [{ comboId: 5, nombre: 'Combo Familiar', precioUnitario: 30000, componentes: COMBO.componentes, nota: 'x' }] });
    expect(c).toMatchObject({ comboId: 5, nombre: 'Combo Familiar', precio: 30000, nota: 'x' });
    expect(c.componentes).toHaveLength(2);
  });

  it('el carrito de la mesera también envía y reconstruye combos', () => {
    const cuerpo = cuerpoMesera([itemDeCombo(COMBO)], { destino: 'Mesa 2', mesa: 2 });
    expect(cuerpo.items).toEqual([{ comboId: 5, cantidad: 1, nota: '' }]);
    const carrito = carritoDesdePedido({ items: [{ comboId: 5, nombre: 'Combo Familiar', precioUnitario: 30000, componentes: COMBO.componentes }] });
    expect(carrito[0]).toMatchObject({ comboId: 5, precio: 30000 });
  });

  it('lineasCombo describe cada componente', () => {
    expect(lineasCombo(COMBO.componentes)).toEqual(['2× Hamburguesa (Doble carne)', '2× Coca-Cola (Personal)']);
    expect(lineasCombo(undefined)).toEqual([]);
  });
});

describe('accionCarrusel', () => {
  const ctx = { combos: [COMBO], platos: [{ id: 2, nombre: 'Hamburguesa' }] };
  it('un combo se agrega; usa el completo si está cargado', () => {
    expect(accionCarrusel({ tipo: 'combo', id: 5, nombre: 'x' }, ctx)).toEqual({ tipo: 'combo', combo: COMBO });
    expect(accionCarrusel({ tipo: 'combo', id: 9, nombre: 'Otro', precio: 100 }, ctx).combo).toMatchObject({ id: 9, precio: 100 });
  });
  it('una promoción con plato abre el plato y sin plato baja al menú', () => {
    expect(accionCarrusel({ tipo: 'promocion', id: 1, nombre: 'p', platoId: 2 }, ctx)).toEqual({ tipo: 'plato', plato: ctx.platos[0] });
    expect(accionCarrusel({ tipo: 'promocion', id: 1, nombre: 'p', platoId: null }, ctx)).toEqual({ tipo: 'menu' });
    expect(accionCarrusel({ tipo: 'promocion', id: 1, nombre: 'p', platoId: 99 }, ctx)).toEqual({ tipo: 'menu' });
  });
});

describe('multimedia', () => {
  it('errorMedia valida formato y tamaño (8 MB)', () => {
    expect(errorMedia({ type: 'image/png', size: 1000 })).toBe('');
    expect(errorMedia({ type: 'video/mp4', size: MAX_MEDIA })).toBe('');
    expect(errorMedia({ type: 'application/pdf', size: 10 })).toMatch(/Formato no permitido/);
    expect(errorMedia({ type: 'video/mp4', size: MAX_MEDIA + 1 })).toMatch(/máximo es 8 MB/);
  });
  it('tipoDataUrl y bytesDataUrl', () => {
    expect(tipoDataUrl('data:video/mp4;base64,AAAA')).toBe('video');
    expect(tipoDataUrl('data:image/gif;base64,AAAA')).toBe('gif');
    expect(tipoDataUrl('data:image/png;base64,AAAA')).toBe('imagen');
    expect(bytesDataUrl('data:image/png;base64,AAAAAAAA')).toBe(6);
  });
  it('leerMedia rechaza antes de leer un archivo inválido', async () => {
    await expect(leerMedia({ type: 'text/plain', size: 5 })).rejects.toThrow(/Formato no permitido/);
  });
});

describe('lógica del formulario de combos', () => {
  const platos = [{ id: 2, variantes: [{ id: 21, precio: 14000 }, { id: 22, precio: 20000 }] }];
  const lleno = () => ({ ...comboVacio(), nombre: ' Duo ', precio: '25000', platos: [{ platoId: '2', varianteId: '22', cantidad: '2' }] });

  it('valida cada campo con su mensaje', () => {
    expect(errorCombo(comboVacio())).toBe('Escribe el nombre');
    expect(errorCombo({ ...comboVacio(), nombre: 'a' })).toBe('El precio debe ser mayor que 0');
    expect(errorCombo({ ...comboVacio(), nombre: 'a', precio: '5' })).toBe('Agrega al menos un plato al combo');
    expect(errorCombo({ ...lleno(), platos: [{ platoId: '2', varianteId: '', cantidad: 1 }] })).toBe('Elige el plato y el tamaño de cada línea');
    expect(errorCombo({ ...lleno(), platos: [{ platoId: '2', varianteId: '22', cantidad: 25 }] })).toBe('La cantidad de cada plato va de 1 a 20');
    expect(errorCombo(lleno())).toBe('');
  });

  it('comboBody normaliza y solo manda media si cambió', () => {
    expect(comboBody(lleno())).toEqual({
      nombre: 'Duo', descripcion: null, precio: 25000, activo: true, fechaLimite: null,
      platos: [{ platoId: 2, varianteId: 22, cantidad: 2 }],
    });
    expect(comboBody({ ...lleno(), media: null }).media).toBeNull();
    expect(comboBody({ ...lleno(), media: 'data:image/png;base64,AA' }).media).toBe('data:image/png;base64,AA');
    expect('media' in comboBody(lleno())).toBe(false);
  });

  it('aFormCombo convierte un combo de la API y precioNormal suma por separado', () => {
    const f = aFormCombo({ nombre: 'Duo', precio: 25000, activo: false, fechaLimite: '2026-12-31', componentes: [{ platoId: 2, varianteId: 22, cantidad: 2 }] });
    expect(f).toMatchObject({ nombre: 'Duo', precio: '25000', activo: false, fechaLimite: '2026-12-31' });
    expect(precioNormal(f, platos)).toBe(40000);
  });
});
