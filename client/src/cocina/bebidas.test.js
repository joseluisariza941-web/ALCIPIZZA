import { describe, expect, it } from 'vitest';
import { validarCompra, deCategoria, reordenar, nombreTipo } from './inventario.js';
import { filasDeFicha, filasPropuestas, productosLibres, soloBebidas, soloPlatos, validarFicha } from './bebidas.js';
import { resumenPagos, validarCobro, porCobrar } from './cobro.js';

const base = { nombre: 'Quatro 237 ml', tipo: 'bebida', cantidad: '24', unidad: 'kg', costo: '36000', surtidor: 'tienda', tipoBebidaId: '1', tamano: '237 ml' };

describe('validarCompra con bebidas', () => {
  it('bebida nueva: crea el producto con tipo, tamaño y unidad und', () => {
    const r = validarCompra(base, []);
    expect(r).toEqual({ nuevo: true, body: { nuevoInsumo: { nombre: 'Quatro 237 ml', tipo: 'bebida', tipoBebidaId: 1, tamano: '237 ml' }, cantidad: 24, unidad: 'und', costo: 36000, surtidorId: null } });
  });
  it('bebida existente: usa insumoId y no pide tipo ni tamaño', () => {
    const r = validarCompra({ ...base, tipoBebidaId: '', tamano: '' }, [{ id: 9, nombre: 'quatro 237 ml', tipo: 'bebida', unidad: 'und' }]);
    expect(r).toEqual({ nuevo: false, body: { insumoId: 9, cantidad: 24, unidad: 'und', costo: 36000, surtidorId: null } });
  });
  it('pide tipo y tamaño si es nueva, y unidades enteras', () => {
    expect(validarCompra({ ...base, tipoBebidaId: '' }, [])).toEqual({ error: 'Elige el tipo de bebida' });
    expect(validarCompra({ ...base, tamano: ' ' }, [])).toEqual({ error: 'Escribe el tamaño (ej: 237 ml)' });
    expect(validarCompra({ ...base, cantidad: '2.5' }, [])).toEqual({ error: 'Las bebidas se cuentan en unidades enteras' });
    expect(validarCompra({ ...base, cantidad: '' }, [])).toEqual({ error: 'Escribe la cantidad (und)' });
  });
  it('insumos y salsas siguen igual', () => {
    expect(validarCompra({ ...base, tipo: 'salsa', unidad: 'g' }, []).body.nuevoInsumo).toEqual({ nombre: 'Quatro 237 ml', tipo: 'salsa', unidad: 'g' });
  });
});

describe('filtros y orden', () => {
  const l = [{ id: 1, tipo: 'insumo' }, { id: 2, tipo: 'salsa' }, { id: 3, tipo: 'bebida', tipoBebidaId: 5 }];
  it('filtra por categoría', () => {
    expect(deCategoria(l, 'todas')).toHaveLength(3);
    expect(deCategoria(l, 'bebida').map(x => x.id)).toEqual([3]);
  });
  it('nombre del tipo', () => {
    expect(nombreTipo(l[2], [{ id: 5, nombre: 'Sprite' }])).toBe('Sprite');
    expect(nombreTipo({ tipoBebida: 'Pepsi' })).toBe('Pepsi');
  });
  it('reordena un tipo', () => {
    const t = [{ id: 1 }, { id: 2 }, { id: 3 }];
    expect(reordenar(t, 2, -1)).toEqual([2, 1, 3]);
    expect(reordenar(t, 1, -1)).toBeNull();
    expect(reordenar(t, 3, 1)).toBeNull();
  });
});

describe('fichas de bebida', () => {
  const productos = [
    { insumoId: 31, nombre: 'Quatro 237 ml', tamano: '237 ml', enVenta: null },
    { insumoId: 32, nombre: 'Quatro 1.5 L', tamano: '1.5 L', enVenta: { platoId: 8, varianteId: 3, precio: 7000 } },
  ];
  it('separa platos y bebidas', () => {
    const l = [{ categoria: 'Pizzas' }, { categoria: 'Bebidas' }];
    expect(soloPlatos(l)).toHaveLength(1);
    expect(soloBebidas(l)[0].categoria).toBe('Bebidas');
  });
  it('propone los productos que aún no están a la venta', () => {
    expect(filasPropuestas(productos)).toEqual([{ insumoId: 31, producto: 'Quatro 237 ml', nombre: '237 ml', precio: '' }]);
  });
  it('ficha existente: sus tamaños; libres = no usados ni de otra ficha', () => {
    const plato = { id: 8, variantes: [{ id: 3, nombre: '1.5 L', precio: 7000, insumoId: 32 }] };
    const filas = filasDeFicha(plato, productos);
    expect(filas).toEqual([{ id: 3, insumoId: 32, producto: 'Quatro 1.5 L', nombre: '1.5 L', precio: '7000' }]);
    expect(productosLibres(productos, filas, plato).map(x => x.insumoId)).toEqual([31]);
  });
  it('valida y arma el cuerpo', () => {
    const tipo = { id: 4, nombre: 'Quatro' };
    expect(validarFicha({ tipo: null, filas: [], plato: null })).toEqual({ error: 'Elige el tipo de bebida' });
    expect(validarFicha({ tipo, filas: [], plato: null })).toEqual({ error: 'Agrega al menos un tamaño' });
    expect(validarFicha({ tipo, filas: [{ insumoId: 31, producto: 'Quatro 237 ml', nombre: '237 ml', precio: '' }], plato: null }))
      .toEqual({ error: 'Escribe el precio de venta de Quatro 237 ml' });
    const r = validarFicha({ tipo, filas: [{ insumoId: 31, producto: 'x', nombre: ' 237 ml ', precio: '3000' }], plato: null });
    expect(r.body).toEqual({ nombre: 'Quatro', emoji: '🥤', categoria: 'Bebidas', activo: true, tipoBebidaId: 4,
      variantes: [{ nombre: '237 ml', precio: 3000, multiplicador: 1, insumoId: 31 }], ingredientes: [], salsas: [], extras: [] });
  });
});

describe('cobro con varios métodos', () => {
  it('calcula lo que falta o sobra', () => {
    expect(resumenPagos(30000, [{ metodo: 'ef', monto: '10000' }])).toMatchObject({ suma: 10000, diferencia: 20000, cuadra: false });
    expect(resumenPagos(30000, [{ metodo: 'ef', monto: '10000' }]).texto).toBe('Faltan $20.000');
    expect(resumenPagos(30000, [{ metodo: 'ef', monto: '35000' }]).texto).toBe('Sobran $5.000');
    expect(resumenPagos(30000, [{ metodo: 'ef', monto: '10000.5' }, { metodo: 'nq', monto: '19999.5' }]).cuadra).toBe(true);
  });
  it('valida métodos, montos y suma', () => {
    expect(validarCobro(30000, [])).toEqual({ error: 'Agrega al menos un método de pago' });
    expect(validarCobro(30000, [{ metodo: '', monto: '30000' }])).toEqual({ error: 'Elige el método de pago de cada fila' });
    expect(validarCobro(30000, [{ metodo: 'ef', monto: '1' }, { metodo: 'ef', monto: '29999' }])).toEqual({ error: 'No repitas el mismo método de pago' });
    expect(validarCobro(30000, [{ metodo: 'ef', monto: '' }])).toEqual({ error: 'Escribe el monto de cada método' });
    expect(validarCobro(30000, [{ metodo: 'ef', monto: '1000' }])).toEqual({ error: 'La suma de los pagos debe ser igual al total' });
    expect(validarCobro(30000, [{ metodo: 'ef', monto: '10000' }, { metodo: 'nq', monto: '20000' }]))
      .toEqual({ body: { pagos: [{ metodo: 'ef', monto: 10000 }, { metodo: 'nq', monto: 20000 }] } });
  });
  it('solo cobra facturas pendientes no canceladas', () => {
    expect(porCobrar({ estado: 'listo', pagoEstado: 'pendiente' })).toBe(true);
    expect(porCobrar({ estado: 'cancelado', pagoEstado: 'pendiente' })).toBe(false);
    expect(porCobrar({ estado: 'entregado', pagoEstado: 'pagado' })).toBe(false);
  });
});
