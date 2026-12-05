// Detalle de un plato pedido (las líneas <br><small> de ticket()/conf()/recibo() originales).
import { lineasComboDetalle, textoPizza } from '../cliente/formato.js';
import { lineaSalsasQuitadas } from '../cliente/menu.js';

/**
 * @param {{ componentes?: {cantidad:number,nombre:string,variante?:string}[], sin?: string[], extras?: string[], salsas?: string[], salsasQuitadas?: string[], nota?: string, prefijoSalsas?: string, preparacion?: string|null, sabores?: {nombre:string}[], mostrarNota?: boolean }} p
 */
export default function DetalleItem({ sin = [], extras = [], salsas = [], salsasQuitadas = [], nota = '', prefijoSalsas = 'salsas: ', mostrarNota = true, componentes = [], preparacion = null, sabores = [] }) {
  return (
    <>
      {textoPizza({ preparacion, sabores }) && <><br /><small>{textoPizza({ preparacion, sabores })}</small></>}
      {lineasComboDetalle(componentes).map((l, i) => <span key={i}><br /><small>{l.texto}</small>{l.detalles.map(d => <span key={d}><br /><small className="dcomp">↳ {d}</small></span>)}</span>)}
      {sin.length > 0 && <><br /><small>sin {sin.join(', ')}</small></>}
      {extras.length > 0 && <><br /><small>+ {extras.join(', ')}</small></>}
      {salsasQuitadas.length > 0 && <><br /><small>{lineaSalsasQuitadas(salsasQuitadas)}</small></>}
      {salsas.length > 0 && <><br /><small>{prefijoSalsas}{salsas.join(', ')}</small></>}
      {mostrarNota && nota && <><br /><small>“{nota}”</small></>}
    </>
  );
}
