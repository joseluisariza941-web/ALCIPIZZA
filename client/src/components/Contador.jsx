// Contador "Cantidad − 1 +" para platos, bebidas y combos (mínimo 1, máximo 50).
import { CANTIDAD_MAX, CANTIDAD_MIN, limitarCantidad } from '../cliente/carrito.js';

/** @param {{ valor:number, onCambiar:(n:number)=>void, etiqueta?:string }} p */
export default function Contador({ valor, onCambiar, etiqueta = 'Cantidad' }) {
  return (
    <div className="cnt" role="group" aria-label={etiqueta}>
      <span className="cnt-t">{etiqueta}</span>
      <button type="button" className="btn s" aria-label="Menos" disabled={valor <= CANTIDAD_MIN}
        onClick={() => onCambiar(limitarCantidad(valor - 1))}>−</button>
      <output aria-label="Cantidad elegida">{valor}</output>
      <button type="button" className="btn s" aria-label="Más" disabled={valor >= CANTIDAD_MAX}
        onClick={() => onCambiar(limitarCantidad(valor + 1))}>+</button>
    </div>
  );
}
