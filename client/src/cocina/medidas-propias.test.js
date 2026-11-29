import { afterEach, describe, expect, it } from 'vitest';
import { convertir, factorUnidad, familiaUnidad, fijarPropias, listaUnidades, reiniciarUnidades } from './unidades.js';
import { validarMedida } from './medidas.js';
import { MAX_MEDIO_BYTES, leerMedio } from './imagen.js';

describe('conversiones y medidas propias', () => {
  afterEach(() => reiniciarUnidades());
  it('convierte masa y volumen dentro de su familia', () => {
    expect(convertir(1, 'kg', 'g')).toBe(1000);
    expect(convertir(1, 'lb', 'g')).toBeCloseTo(453.592, 2);
    expect(convertir(2, 'L', 'ml')).toBe(2000);
    expect(convertir(500, 'ml', 'L')).toBeCloseTo(0.5);
    expect(convertir(3, 'und', 'und')).toBe(3);
  });
  it('no convierte entre familias distintas', () => {
    expect(convertir(5, 'kg', 'L')).toBe(5);
    expect(convertir(5, 'und', 'g')).toBe(5);
  });
  it('las medidas propias entran en la lista y convierten con su factor', () => {
    fijarPropias([{ id: 1, codigo: 'cda', nombre: 'Cucharada', familia: 'volumen', factor: 15 }]);
    expect(familiaUnidad('cda')).toBe('volumen');
    expect(factorUnidad('cda')).toBe(15);
    expect(convertir(2, 'cda', 'ml')).toBe(30);
    expect(listaUnidades().some(u => u.valor === 'cda')).toBe(true);
    reiniciarUnidades();
    expect(listaUnidades().some(u => u.valor === 'cda')).toBe(false);
  });
});

const ok = { codigo: 'cda', nombre: 'Cucharada', familia: 'volumen', propia: '', factor: '15' };

describe('validarMedida', () => {
  it('arma el cuerpo de la API', () => {
    expect(validarMedida(ok)).toEqual({ body: { codigo: 'cda', nombre: 'Cucharada', familia: 'volumen', factor: 15 } });
  });
  it('usa la familia propia en minúsculas y factor 1 por defecto', () => {
    expect(validarMedida({ ...ok, familia: '__propia__', propia: ' Porciones ', factor: '' }))
      .toEqual({ body: { codigo: 'cda', nombre: 'Cucharada', familia: 'porciones', factor: 1 } });
  });
  it('rechaza datos inválidos', () => {
    expect(validarMedida({ ...ok, nombre: ' ' })).toHaveProperty('error');
    expect(validarMedida({ ...ok, codigo: '' })).toHaveProperty('error');
    expect(validarMedida({ ...ok, codigo: 'abcdefghijk' })).toHaveProperty('error');
    expect(validarMedida({ ...ok, codigo: 'KG' })).toHaveProperty('error');
    expect(validarMedida({ ...ok, familia: '__propia__', propia: '' })).toHaveProperty('error');
    expect(validarMedida({ ...ok, factor: '0' })).toHaveProperty('error');
    expect(validarMedida({ ...ok, factor: '-2' })).toHaveProperty('error');
  });
});

const archivo = (bytes, tipo, nombre) => new File([new Uint8Array(bytes)], nombre, { type: tipo });

describe('leerMedio', () => {
  it('acepta mp4 y webm livianos', async () => {
    expect(await leerMedio(archivo(100, 'video/mp4', 'a.mp4'))).toMatch(/^data:video\/mp4;base64,/);
    expect(await leerMedio(archivo(100, 'video/webm', 'a.webm'))).toMatch(/^data:video\/webm;base64,/);
  });
  it('rechaza con un mensaje claro lo que pesa más de 8 MB', async () => {
    await expect(leerMedio(archivo(MAX_MEDIO_BYTES + 1, 'video/mp4', 'a.mp4'))).rejects.toThrow(/máximo es 8 MB/);
    await expect(leerMedio(archivo(MAX_MEDIO_BYTES + 1, 'image/gif', 'a.gif'))).rejects.toThrow(/máximo es 8 MB/);
  });
  it('rechaza formatos no admitidos', async () => {
    await expect(leerMedio(archivo(10, 'application/pdf', 'a.pdf'))).rejects.toThrow(/Formato no admitido/);
  });
});
