// Formatos compartidos (mismos que app.js original: $$, fd, h12).

/** Líneas de lo que lleva un combo: [{cantidad, nombre, variante}] → ["2× Hamburguesa (Doble carne)"]. @param {{cantidad:number,nombre:string,variante?:string}[]} [cs] */
export const lineasCombo = cs => (cs || []).map(c => `${c.cantidad}× ${c.nombre}${c.variante ? ` (${c.variante})` : ''}`);

/** Pesos colombianos sin decimales: 28000 → "$28.000". @param {number} n */
export const pesos = n => '$' + Math.round(Number(n) || 0).toLocaleString('es-CO');

/** Fecha corta "05 mar., 07:07 p. m." como fd() original. @param {string|number|Date} t */
export const fechaCorta = t => new Date(t).toLocaleString('es-CO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Hora decimal a 12 h: 18.5 → "6:30 pm". @param {number} n */
export const h12 = n => {
  const h = Math.floor(n);
  return (h % 12 || 12) + ':' + String(Math.round((n - h) * 60)).padStart(2, '0') + (h < 12 ? ' am' : ' pm');
};

/**
 * Precio de un ítem de pedido de la API. `precioUnitario` ya incluye variante + extras
 * (lo calcula el servidor, ver docs/API.md), así que no se vuelven a sumar.
 * @param {{ precioUnitario:number }} c
 */
export const precioItem = c => c.precioUnitario || 0;

/** Cantidad de una línea (ItemPedido o ítem del carrito); sin dato vale 1. @param {{ cantidad?:number }} c */
export const cantidadItem = c => (Number(c?.cantidad) > 0 ? Number(c.cantidad) : 1);

/** Subtotal de una línea de pedido de la API: precio por unidad × cantidad. @param {{ precioUnitario:number, cantidad?:number }} c */
export const subtotalItem = c => precioItem(c) * cantidadItem(c);

/** Nombre con su cantidad cuando es más de una: "2 × Hamburguesa Clásica". @param {{ cantidad?:number }} c @param {string} nombre */
export const conCantidad = (c, nombre) => (cantidadItem(c) > 1 ? `${cantidadItem(c)} × ${nombre}` : nombre);

/** Con qué se pagó: el método, o el desglose "Nequi $30.000 + Efectivo $17.000" si fue pago mixto. @param {any} o Pedido de la API */
export const textoPagadoCon = o => (Array.isArray(o?.pagos) && o.pagos.length > 1
  ? o.pagos.map(p => `${p.metodoPago?.nombre || p.metodoPago?.codigo || ""} ${pesos(p.monto)}`).join(' + ')
  : o?.metodoPago?.nombre || '');
