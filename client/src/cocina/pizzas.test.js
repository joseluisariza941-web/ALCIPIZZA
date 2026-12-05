import { describe, expect, it } from 'vitest';
import { tamanoAForm, preparacionAForm, validarTamano, validarPreparacion } from './pizzas.js';

describe('tamaños de pizza', () => {
  it('formulario nuevo: consumo 1, orden 0 y activo', () => {
    expect(tamanoAForm(null)).toEqual({ nombre: '', precio: '', porciones: '', multiplicador: '1', orden: '0', activo: true });
  });
  it('arma el cuerpo con números', () => {
    const f = tamanoAForm({ id: 1, nombre: ' Mediana ', precio: 30000, porciones: 8, multiplicador: 1, orden: 2, activo: false });
    expect(validarTamano(f)).toEqual({ body: { nombre: 'Mediana', precio: 30000, multiplicador: 1, porciones: 8, orden: 2, activo: false } });
  });
  it('valida nombre, precio entero, porciones 1..100 y consumo > 0', () => {
    const ok = { nombre: 'X', precio: '1000', porciones: '4', multiplicador: '0.5', orden: '0', activo: true };
    expect(validarTamano({ ...ok, nombre: ' ' })).toHaveProperty('error');
    expect(validarTamano({ ...ok, precio: '' })).toHaveProperty('error');
    expect(validarTamano({ ...ok, precio: '10.5' })).toHaveProperty('error');
    expect(validarTamano({ ...ok, precio: '-1' })).toHaveProperty('error');
    expect(validarTamano({ ...ok, porciones: '0' })).toHaveProperty('error');
    expect(validarTamano({ ...ok, porciones: '101' })).toHaveProperty('error');
    expect(validarTamano({ ...ok, multiplicador: '0' })).toHaveProperty('error');
    expect(validarTamano(ok).body.multiplicador).toBe(0.5);
  });
});

describe('combinaciones de pizza', () => {
  it('formulario nuevo: 1 sabor', () => {
    expect(preparacionAForm(null)).toEqual({ nombre: '', sabores: '1', orden: '0', activo: true });
  });
  it('sabores de 1 a 4', () => {
    const ok = { nombre: 'Mitad y mitad', sabores: '2', orden: '1', activo: true };
    expect(validarPreparacion(ok)).toEqual({ body: { nombre: 'Mitad y mitad', sabores: 2, orden: 1, activo: true } });
    expect(validarPreparacion({ ...ok, sabores: '0' })).toHaveProperty('error');
    expect(validarPreparacion({ ...ok, sabores: '5' })).toHaveProperty('error');
    expect(validarPreparacion({ ...ok, nombre: '' })).toHaveProperty('error');
  });
});
