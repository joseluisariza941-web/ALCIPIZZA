// Domicilio mínimo: "a partir de $X". 0 o vacío = sin mínimo.
import { pesos } from './formato.js';

/** @param {any} v */
export const minimoDomicilio = v => Math.max(0, Math.round(Number(v) || 0));

/** ¿El subtotal no alcanza el mínimo? @param {number} subtotal @param {any} minimo */
export const faltaMinimo = (subtotal, minimo) => { const m = minimoDomicilio(minimo); return m > 0 && subtotal < m; };

/** Texto del aviso, o '' si no hay mínimo. @param {any} minimo */
export const textoMinimo = minimo => (minimoDomicilio(minimo) > 0 ? `Domicilios a partir de ${pesos(minimoDomicilio(minimo))}` : '');
