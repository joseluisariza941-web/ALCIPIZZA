// Detalle de un plato pedido (las líneas <br><small> de ticket()/conf()/recibo() originales).
import { lineasCombo } from '../cliente/formato.js';
import { lineaSalsasQuitadas } from '../cliente/menu.js';

/**
 * @param {{ componentes?: {cantidad:number,nombre:string,variante?:string}[], sin?: string[], extras?: string[], salsas?: string[], salsasQuitadas?: string[], nota?: string, prefijoSalsas?: string, mostrarNota?: boolean }} p
 */
export default function DetalleItem({ sin = [], extras = [], salsas = [], salsasQuitadas = [], nota = '', prefijoSalsas = 'salsas: ', mostrarNota = true, componentes = [] }) {
  return (
    <>
      {lineasCombo(componentes).map(l => <span key={l}><br /><small>{l}</small></span>)}
      {sin.length > 0 && <><br /><small>sin {sin.join(', ')}</small></>}
      {extras.length > 0 && <><br /><small>+ {extras.join(', ')}</small></>}
      {salsasQuitadas.length > 0 && <><br /><small>{lineaSalsasQuitadas(salsasQuitadas)}</small></>}
      {salsas.length > 0 && <><br /><small>{prefijoSalsas}{salsas.join(', ')}</small></>}
      {mostrarNota && nota && <><br /><small>“{nota}”</small></>}
    </>
  );
}
