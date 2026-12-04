// Lógica pura del cobro de una factura con uno o varios métodos de pago.
import { money } from './util.js';

const r2 = n => Math.round(n * 100) / 100;

/**
 * Suma de los montos y cuánto falta o sobra frente al total.
 * @param {number} total @param {{metodo:string, monto:string|number}[]} filas
 */
export function resumenPagos(total, filas) {
  const suma = r2(filas.reduce((a, f) => a + (+f.monto || 0), 0));
  const diferencia = r2(total - suma);
  const texto = diferencia === 0 ? 'La suma coincide con el total' : diferencia > 0 ? `Faltan ${money(diferencia)}` : `Sobran ${money(-diferencia)}`;
  return { suma, diferencia, cuadra: diferencia === 0, texto };
}

/**
 * Cuerpo de POST /api/pedidos/:id/pago, o el error a mostrar.
 * @param {number} total @param {{metodo:string, monto:string|number}[]} filas
 * @returns {{error:string} | {body:{pagos:{metodo:string, monto:number}[]}}}
 */
export function validarCobro(total, filas) {
  if (!filas.length) return { error: 'Agrega al menos un método de pago' };
  const usados = new Set();
  for (const f of filas) {
    if (!f.metodo) return { error: 'Elige el método de pago de cada fila' };
    if (usados.has(f.metodo)) return { error: 'No repitas el mismo método de pago' };
    usados.add(f.metodo);
    if (!(+f.monto > 0)) return { error: 'Escribe el monto de cada método' };
  }
  if (!resumenPagos(total, filas).cuadra) return { error: 'La suma de los pagos debe ser igual al total' };
  return { body: { pagos: filas.map(f => ({ metodo: f.metodo, monto: r2(+f.monto) })) } };
}

/** ¿La factura está por cobrar? (no cancelada y con pago pendiente). */
export const porCobrar = o => o.estado !== 'cancelado' && o.pagoEstado === 'pendiente';
