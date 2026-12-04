import { useState } from 'react';
import Medio from '../components/Medio.jsx';
import { useCarga } from './hooks.js';
import { pesos } from '../cliente/formato.js';
import { api } from '../api.js';
import ConfirmarBorrar from './ConfirmarBorrar.jsx';
import { exito, toastError } from './toast.js';

const Kpi = ({ valor, texto }) => <div className="card kpi"><b>{valor}</b><small>{texto}</small></div>;

/** Estadísticas de promociones y combos: vendidos, ingresos por cada uno y combo estrella. */
export default function EstadisticasPromos() {
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [reiniciando, setReiniciando] = useState(false);
  const qs = [desde && `desde=${desde}`, hasta && `hasta=${hasta}`].filter(Boolean).join('&');
  const r = useCarga(`/api/promociones/estadisticas${qs ? '?' + qs : ''}`, /** @type {any} */ (null));
  const d = r.data;
  const p = d?.promociones;
  const c = d?.combos;

  async function reiniciar() {
    try {
      await api.post('/api/admin/promociones/reiniciar', { confirmar: 'BORRAR' });
      exito('Estadísticas de promociones reiniciadas');
      setReiniciando(false);
      await r.recargar();
    } catch (e) { toastError(e); }
  }

  return (
    <>
      <div className="row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <h3>Estadísticas</h3>
        <button className="btn s" style={{ background: '#c4161c', color: '#fff' }} onClick={() => setReiniciando(true)}>Reiniciar Promociones</button>
      </div>
      <div className="fg">
        <label>Desde<input type="date" value={desde} onChange={e => setDesde(e.target.value)} /></label>
        <label>Hasta<input type="date" value={hasta} onChange={e => setHasta(e.target.value)} /></label>
      </div>
      {!d ? <p className="sm">{r.cargando ? 'Cargando…' : 'No se pudieron cargar las estadísticas'}</p> : (
        <>
          <div className="kpis">
            <Kpi valor={p.pedidos} texto="Pedidos con promoción" />
            <Kpi valor={pesos(p.descuentoTotal)} texto="Descuento dado" />
            <Kpi valor={`${p.porcentajePedidos}%`} texto="De los pedidos usan promoción" />
            <Kpi valor={c.unidades} texto="Combos vendidos" />
            <Kpi valor={pesos(c.ingresos)} texto="Ingresos por combos" />
            <Kpi valor={`${c.porcentajeVentas}%`} texto="De las ventas son combos" />
            <Kpi valor={pesos(p.ticketPromedioConPromo)} texto="Ticket promedio con promoción" />
            <Kpi valor={pesos(p.ticketPromedioSinPromo)} texto="Ticket promedio sin promoción" />
          </div>
          {c.estrella && (
            <div className="card estrella" aria-label="Combo estrella">
              {c.estrella.mediaUrl && <Medio src={c.estrella.mediaUrl} tipo={c.estrella.mediaTipo} alt={c.estrella.nombre} />}
              <div>
                <span className="bd on">⭐ Combo estrella</span>
                <h3>{c.estrella.nombre}</h3>
                <p className="sm">{c.estrella.unidades} vendidos · {pesos(c.estrella.ingresos)}</p>
              </div>
            </div>
          )}
          <h3 style={{ marginTop: '1rem' }}>Ingresos por promoción</h3>
          <div className="card scr tablaw">
            <table>
              <thead><tr><th>Promoción</th><th>Pedidos</th><th>Descuento</th><th>Ingresos</th></tr></thead>
              <tbody>
                {p.porPromocion.length ? p.porPromocion.map(x => (
                  <tr key={x.promocionId ?? x.nombre}><td>{x.nombre}</td><td>{x.pedidos}</td><td>{pesos(x.descuento)}</td><td>{pesos(x.ingresos)}</td></tr>
                )) : <tr><td colSpan={4}>Aún no se vendió con promociones</td></tr>}
              </tbody>
            </table>
          </div>
          <h3 style={{ marginTop: '1rem' }}>Ingresos por combo</h3>
          <div className="card scr tablaw">
            <table>
              <thead><tr><th>Combo</th><th>Vendidos</th><th>Pedidos</th><th>Ingresos</th></tr></thead>
              <tbody>
                {c.porCombo.length ? c.porCombo.map(x => (
                  <tr key={x.comboId ?? x.nombre}><td>{x.nombre}{x.eliminado ? ' (eliminado)' : ''}</td><td>{x.unidades}</td><td>{x.pedidos}</td><td>{pesos(x.ingresos)}</td></tr>
                )) : <tr><td colSpan={4}>Aún no se vendieron combos</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
      {reiniciando && (
        <ConfirmarBorrar titulo="Reiniciar Promociones" boton="Reiniciar Promociones" onConfirmar={reiniciar} onCerrar={() => setReiniciando(false)}>
          <p className="sm">Borra de verdad las estadísticas de promociones y de combos: vuelven a cero. No se pueden recuperar.</p>
          <p><b>Las promociones y los combos configurados no se tocan</b>, ni tampoco los pedidos ni las facturas.</p>
        </ConfirmarBorrar>
      )}
    </>
  );
}
