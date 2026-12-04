// Funciones puras del menú compartidas por el cliente y la mesera.
import { esBebida } from './carrito.js';

/**
 * Categorías para los chips de la portada: "Todo" primero, las comidas en el orden en que llegan
 * (ya vienen por `orden`) y las bebidas siempre de última.
 * @param {{categoria:string}[]} platos
 */
export function categoriasMenu(platos) {
  const cats = [...new Set(platos.map(p => p.categoria))];
  return ['Todo', ...cats.filter(c => !esBebida(c)), ...cats.filter(c => esBebida(c))];
}

/** Salsas que ofrece el plato y el cliente apagó. @param {{salsas?:string[]}} plato @param {string[]} [elegidas] */
export const salsasQuitadas = (plato, elegidas = []) => (plato?.salsas || []).filter(s => !elegidas.includes(s));

/** Línea de ticket para las salsas quitadas: "Sin Salsa Rosada, Salsa BBQ." @param {string[]} [quitadas] */
export const lineaSalsasQuitadas = quitadas => (quitadas?.length ? `Sin ${quitadas.join(', ')}.` : '');
