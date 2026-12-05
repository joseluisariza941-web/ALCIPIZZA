import { useState } from 'react';
import { api } from '../api.js';
import { usePublicConfig } from '../components/ConfigContext.jsx';
import { lineasComboDetalle, textoPagadoCon, textoPizza } from '../cliente/formato.js';
import { lineaSalsasQuitadas } from '../cliente/menu.js';
import { botonEstado, hora, money, siguienteEstado, waLink } from './util.js';
import { exito, toastError } from './toast.js';
import CobroModal from '../personal/CobroModal.jsx';
import EtiquetasPedido from '../personal/EtiquetasPedido.jsx';
import WaIcon from './WaIcon.jsx';
import { DestinoMesa } from '../components/IconoMesa.jsx';

/** Estado de pago (pgb original). */
const Pago = ({ o }) => (o.pagoEstado === 'pagado'
  ? <span className="bd">✅ Pagado · {textoPagadoCon(o)}</span>
  : <span className="bd">⏳ Cobro pendiente</span>);

/** Ítem del pedido con sin, extras, salsas y nota. */
function Item({ c }) {
  return (
    <p>
      {c.cantidad ?? 1}× {c.emoji} {c.nombre} ({c.variante})
      {textoPizza(c) && <><br /><small>{textoPizza(c)}</small></>}
      {lineasComboDetalle(c.componentes).map((l, i) => <span key={i}><br /><small>{l.texto}</small>{l.detalles.map(d => <span key={d}><br /><small className="dcomp">↳ {d}</small></span>)}</span>)}
      {c.sin?.length > 0 && <><br /><small>SIN {c.sin.join(', ')}</small></>}
      {c.extras?.length > 0 && <><br /><small>+ {c.extras.map(e => e.nombre).join(', ')}</small></>}
      {c.salsasQuitadas?.length > 0 && <><br /><small>{lineaSalsasQuitadas(c.salsasQuitadas)}</small></>}
      {c.salsas?.length > 0 && <><br /><small>SALSAS: {c.salsas.join(', ')}</small></>}
      {c.nota && <><br /><small>“{c.nota}”</small></>}
    </p>
  );
}

/** Tarjeta de pedido (kp original). */
function Ticket({ o, onEstado, onWa, onCobrar }) {
  const sig = siguienteEstado(o.estado);
  return (
    <div className="tk">
      <div className="r"><h3>#{o.id}</h3><span className="bd">{o.origen === 'web' ? '🌐 Web' : '🧑‍🍳 ' + (o.mesera?.nombre || '')}</span></div>
      <p>
        <b><DestinoMesa destino={o.destino} mesa={o.mesa} /></b>{o.cliente ? ' · ' + o.cliente : ''}
        {o.direccion && <><br />{o.direccion}</>}
        {o.telefono && <><br />📞 {o.telefono}</>}
      </p>
      <hr />
      {o.items.map((c, i) => <Item key={c.id ?? i} c={c} />)}
      <hr />
      <p className="r"><small>{hora(o.creadoEn)}</small><b>{money(o.total)}</b></p>
      <p><Pago o={o} /></p>
      <EtiquetasPedido o={o} />
      {o.pagoEstado !== 'pagado' && (o.estado === 'listo' || o.estado === 'entregado') && (
        <button className="btn s" style={{ width: '100%', marginTop: '.5rem' }} onClick={() => onCobrar(o)}>Confirmar pago</button>
      )}
      {sig && <button className="btn" style={{ width: '100%', marginTop: '.5rem' }} onClick={() => onEstado(o, sig)}>{botonEstado(o.estado)}</button>}
      <button className="btn s wa" style={{ width: '100%', marginTop: '.5rem' }} onClick={() => onWa(o)}><WaIcon /> Enviar al WhatsApp</button>
      {(o.estado === 'nuevo' || o.estado === 'preparando') && (
        <button className="btn s y" style={{ width: '100%', marginTop: '.5rem' }} onClick={() => onEstado(o, 'cancelado')}>Cancelar pedido</button>
      )}
    </div>
  );
}

/**
 * Pestaña Pedidos: tablero del día.
 * @param {{ pedidos: any[], recargar: () => Promise<void> }} p
 */
export default function Pedidos({ pedidos, recargar }) {
  const { config: cfg, pagos, puntos } = usePublicConfig();
  const [cobro, setCobro] = useState(null);
  const act = pedidos.filter(o => o.estado === 'nuevo' || o.estado === 'preparando');
  const listos = pedidos.filter(o => o.estado === 'listo');

  async function onEstado(o, estado) {
    if (estado === 'cancelado' && !confirm(`¿Cancelar el pedido #${o.id}?`)) return;
    try { await api.patch(`/api/pedidos/${o.id}/estado`, { estado }); exito('Pedido actualizado'); } catch (e) { toastError(e); }
    await recargar();
  }
  const onWa = o => open(waLink(o, cfg), '_blank');

  return (
    <>
      <h2>En cocina</h2>
      <p className="sm" style={{ margin: '.5rem 0 1.2rem' }}>{listos.length} pedido(s) listo(s) esperando entrega.</p>
      {act.length
        ? <div className="tks">{act.map(o => <Ticket key={o.id} o={o} onEstado={onEstado} onWa={onWa} onCobrar={setCobro} />)}</div>
        : <div className="card">Sin pedidos por ahora. Cuando llegue uno, suena la campana.</div>}
      {listos.length > 0 && (
        <>
          <h2 style={{ marginTop: '1.5rem' }}>Listos para entregar</h2>
          <div className="tks">{listos.map(o => <Ticket key={o.id} o={o} onEstado={onEstado} onWa={onWa} onCobrar={setCobro} />)}</div>
        </>
      )}
      {cobro && <CobroModal o={cobro} pagos={pagos} puntos={puntos} onCobrado={recargar} onCerrar={() => setCobro(null)} />}
    </>
  );
}
