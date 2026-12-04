import { useState } from 'react';
import { api } from '../api.js';
import Modal from '../components/Modal.jsx';
import { useCarga } from './hooks.js';
import { fd } from './util.js';
import { TIPOS_MOV, puntosTxt } from './puntos.js';
import { exito, toastError } from './toast.js';

/** Movimientos de puntos de un cliente. */
export function Movimientos({ celular, onCerrar }) {
  const r = useCarga(`/api/puntos/clientes/${celular}/movimientos`, /** @type {any} */ (null));
  const d = r.data;
  return (
    <Modal>
      <div className="card scr" role="dialog" aria-label="Movimientos de puntos">
        <h3>{d?.nombre || celular}</h3>
        {d && <p className="sm">Celular {d.celular} · Saldo: <b>{d.saldo}</b> puntos</p>}
        <table>
          <thead><tr><th>Fecha</th><th>Tipo</th><th>Pedido</th><th>Puntos</th></tr></thead>
          <tbody>
            {d?.movimientos?.length ? d.movimientos.map(m => (
              <tr key={m.id}><td>{fd(m.creadoEn)}</td><td>{TIPOS_MOV[m.tipo] || m.tipo}</td><td>{m.pedidoId ? '#' + m.pedidoId : '—'}</td><td>{puntosTxt(m.puntos)}</td></tr>
            )) : <tr><td colSpan={4}>{r.cargando ? 'Cargando…' : 'Sin movimientos'}</td></tr>}
          </tbody>
        </table>
        <button className="btn s y" style={{ marginTop: '.8rem' }} onClick={onCerrar}>Cerrar</button>
      </div>
    </Modal>
  );
}

/** Ventana para cambiar el nombre y el celular de un cliente. El error del servidor (p. ej. celular repetido) se muestra en la ventana. */
function EditarCliente({ cliente, onCerrar, onGuardado }) {
  const [nombre, setNombre] = useState(cliente.nombre || '');
  const [celular, setCelular] = useState(cliente.celular);
  const [error, setError] = useState('');
  async function guardar() {
    setError('');
    const body = { nombre: nombre.trim() || null, celular: celular.trim() };
    if (!body.celular) return setError('Escribe el celular');
    try {
      await api.put(`/api/admin/clientes/${cliente.celular}`, body);
      exito('Cliente actualizado');
      onGuardado();
    } catch (e) { setError(e?.message || 'No se pudo guardar'); }
  }
  return (
    <Modal>
      <div className="card" role="dialog" aria-label="Editar cliente">
        <h3>Editar cliente</h3>
        <label>Nombre<input value={nombre} onChange={e => setNombre(e.target.value)} /></label>
        <label>Celular<input inputMode="tel" value={celular} onChange={e => setCelular(e.target.value)} /></label>
        {error && <p role="alert" className="sm" style={{ color: '#c4161c' }}>{error}</p>}
        <div className="row" style={{ marginTop: '.8rem' }}>
          <button className="btn s y" onClick={onCerrar}>Cancelar</button>
          <button className="btn s" onClick={guardar}>Guardar</button>
        </div>
      </div>
    </Modal>
  );
}

/** Pestaña Clientes: saldo de puntos por celular o nombre. */
export default function Clientes() {
  const [q, setQ] = useState('');
  const [abierto, setAbierto] = useState(/** @type {string|null} */ (null));
  const [editando, setEditando] = useState(/** @type {any} */ (null));
  const r = useCarga(`/api/puntos/clientes?q=${encodeURIComponent(q.trim())}`, /** @type {any[]} */ ([]));
  async function eliminar(c) {
    if (!confirm(`¿Eliminar a ${c.nombre || c.celular} (${c.celular})?

Se borran también sus puntos (${c.saldo} pts) y todo su historial de puntos. No se puede deshacer.`)) return;
    try { await api.del(`/api/admin/clientes/${c.celular}`); exito('Cliente eliminado'); } catch (e) { toastError(e); }
    r.recargar();
  }
  return (
    <>
      <h2>Clientes</h2>
      <div className="card scr" style={{ margin: '1rem 0' }}>
        <input placeholder="🔎 Buscar por celular o nombre" aria-label="Buscar cliente" value={q} onChange={e => setQ(e.target.value)} style={{ margin: '.6rem 0' }} />
        <table>
          <thead><tr><th>Cliente</th><th>Celular</th><th>Saldo</th><th /></tr></thead>
          <tbody>
            {r.data.length ? r.data.map(c => (
              <tr key={c.celular}>
                <td>{c.nombre || '—'}</td><td>{c.celular}</td><td><b>{c.saldo}</b> pts</td>
                <td>
                  <button className="btn s y" onClick={() => setAbierto(c.celular)}>Ver movimientos</button>{' '}
                  <button className="btn s y" aria-label={`Editar ${c.nombre || c.celular}`} onClick={() => setEditando(c)}>Editar</button>{' '}
                  <button className="btn s" aria-label={`Eliminar ${c.nombre || c.celular}`} onClick={() => eliminar(c)}>Eliminar</button>
                </td>
              </tr>
            )) : <tr><td colSpan={4}>Sin clientes</td></tr>}
          </tbody>
        </table>
      </div>
      {abierto && <Movimientos celular={abierto} onCerrar={() => setAbierto(null)} />}
      {editando && <EditarCliente cliente={editando} onCerrar={() => setEditando(null)} onGuardado={() => { setEditando(null); r.recargar(); }} />}
    </>
  );
}
