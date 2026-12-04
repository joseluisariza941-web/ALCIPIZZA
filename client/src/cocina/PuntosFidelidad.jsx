import { useState } from 'react';
import { api } from '../api.js';
import { useCarga } from './hooks.js';
import ConfirmarBorrar from './ConfirmarBorrar.jsx';
import { exito, toastError } from './toast.js';
import { Movimientos } from './Clientes.jsx';
import { fd } from './util.js';
import { TIPOS_MOV, puntosTxt } from './puntos.js';

const Kpi = ({ valor, texto }) => <div className="card kpi"><b>{valor}</b><small>{texto}</small></div>;

/** Puntos de Fidelidad: clientes con su saldo, historial reciente y estadísticas. */
export default function PuntosFidelidad() {
  const [q, setQ] = useState('');
  const [abierto, setAbierto] = useState(/** @type {string|null} */ (null));
  const est = useCarga('/api/puntos/estadisticas', /** @type {any} */ (null));
  const cli = useCarga(`/api/puntos/clientes?q=${encodeURIComponent(q.trim())}`, /** @type {any[]} */ ([]));
  const e = est.data;
  const [reiniciando, setReiniciando] = useState(false);

  async function reiniciar() {
    try {
      await api.post('/api/admin/puntos/reiniciar', { confirmar: 'BORRAR' });
      exito('Puntos de fidelidad reiniciados');
      setReiniciando(false);
      await Promise.all([est.recargar(), cli.recargar()]);
    } catch (err) { toastError(err); }
  }

  return (
    <>
      <div className="row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <h3>Puntos de Fidelidad</h3>
        <button className="btn s" style={{ background: '#c4161c', color: '#fff' }} onClick={() => setReiniciando(true)}>Reiniciar Puntos de Fidelidad</button>
      </div>
      {e && !e.activo && <p className="sm">El programa de puntos está apagado: los clientes no ganan ni canjean puntos (se activa en Ajustes).</p>}
      {e && (
        <div className="kpis">
          <Kpi valor={e.emitidos} texto="Puntos emitidos" />
          <Kpi valor={e.canjeados} texto="Puntos canjeados" />
          <Kpi valor={e.saldoTotal} texto="Puntos en circulación" />
          <Kpi valor={e.clientesActivos} texto={e.diasActivos ? `Clientes activos (${e.diasActivos} días)` : 'Clientes activos'} />
          <Kpi valor={e.clientes} texto="Clientes con puntos" />
        </div>
      )}
      {e?.top?.length > 0 && (
        <>
          <h3 style={{ marginTop: '1rem' }}>Mejores clientes</h3>
          <div className="card scr tablaw">
            <table>
              <thead><tr><th>Cliente</th><th>Celular</th><th>Ganados</th><th>Canjeados</th><th>Saldo</th></tr></thead>
              <tbody>
                {e.top.map(t => <tr key={t.celular}><td>{t.nombre || '—'}</td><td>{t.celular}</td><td>{t.ganados}</td><td>{t.canjeados}</td><td><b>{t.saldo}</b></td></tr>)}
              </tbody>
            </table>
          </div>
        </>
      )}
      <h3 style={{ marginTop: '1rem' }}>Clientes y puntos</h3>
      <div className="card scr tablaw" style={{ margin: '.6rem 0 1rem' }}>
        <input placeholder="🔎 Buscar por celular o nombre" aria-label="Buscar cliente" value={q} onChange={ev => setQ(ev.target.value)} style={{ margin: '.6rem 0' }} />
        <table>
          <thead><tr><th>Cliente</th><th>Celular</th><th>Saldo</th><th /></tr></thead>
          <tbody>
            {cli.data.length ? cli.data.map(c => (
              <tr key={c.celular}>
                <td>{c.nombre || '—'}</td><td>{c.celular}</td><td><b>{c.saldo}</b> pts</td>
                <td><button className="btn s y" onClick={() => setAbierto(c.celular)}>Ver historial</button></td>
              </tr>
            )) : <tr><td colSpan={4}>Sin clientes</td></tr>}
          </tbody>
        </table>
      </div>
      <h3>Últimos movimientos</h3>
      <div className="card scr tablaw">
        <table>
          <thead><tr><th>Fecha</th><th>Cliente</th><th>Tipo</th><th>Pedido</th><th>Puntos</th></tr></thead>
          <tbody>
            {e?.recientes?.length ? e.recientes.map(m => (
              <tr key={m.id}><td>{fd(m.creadoEn)}</td><td>{m.nombre || m.celular}</td><td>{TIPOS_MOV[m.tipo] || m.tipo}</td><td>{m.pedidoId ? '#' + m.pedidoId : '—'}</td><td>{puntosTxt(m.puntos)}</td></tr>
            )) : <tr><td colSpan={5}>Sin movimientos</td></tr>}
          </tbody>
        </table>
      </div>
      {reiniciando && (
        <ConfirmarBorrar titulo="Reiniciar Puntos de Fidelidad" boton="Reiniciar Puntos de Fidelidad" onConfirmar={reiniciar} onCerrar={() => setReiniciando(false)}>
          <p><b>Todos los clientes quedarán con 0 puntos.</b></p>
          <p className="sm">Se borra de verdad todo el historial de movimientos de puntos y no se puede deshacer. Los clientes se conservan.</p>
        </ConfirmarBorrar>
      )}
      {abierto && <Movimientos celular={abierto} onCerrar={() => setAbierto(null)} />}
    </>
  );
}
