import { useState } from 'react';
import { api } from '../api.js';
import Modal from '../components/Modal.jsx';
import Medio from '../components/Medio.jsx';
import CampoMedia from './CampoMedia.jsx';
import { reordenar } from './inventario.js';
import { aviso, exito, toastError } from './toast.js';

/** Ventana para crear o editar un tipo de bebida: nombre y foto, GIF o video. */
function TipoModal({ tipo, onCerrar, onGuardado }) {
  const [nombre, setNombre] = useState(tipo?.nombre ?? '');
  const [media, setMedia] = useState(/** @type {string|null|undefined} */ (undefined));

  async function guardar() {
    const n = nombre.trim();
    if (!n) return aviso('Escribe el nombre del tipo');
    const body = { nombre: n, ...(media !== undefined ? { media } : {}) };
    try {
      if (tipo) await api.put(`/api/tipos-bebida/${tipo.id}`, body);
      else await api.post('/api/tipos-bebida', body);
      exito(tipo ? 'Tipo de bebida actualizado' : 'Tipo de bebida creado');
      onGuardado();
    } catch (e) { toastError(e); }
  }

  return (
    <Modal>
      <div className="card" role="dialog" aria-label={tipo ? 'Editar tipo de bebida' : 'Nuevo tipo de bebida'} style={{ maxWidth: 460, width: '92%', maxHeight: '92vh', overflow: 'auto' }}>
        <h3>{tipo ? 'Editar' : 'Nuevo'} tipo de bebida</h3>
        <label>Nombre<input value={nombre} maxLength={60} onChange={e => setNombre(e.target.value)} /></label>
        <CampoMedia valor={media} actual={{ url: tipo?.mediaUrl ?? null, tipo: tipo?.mediaTipo ?? null }} onCambio={setMedia} />
        <div className="row" style={{ marginTop: '.8rem' }}>
          <button className="btn s" onClick={guardar}>Guardar</button>
          <button className="btn s y" onClick={onCerrar}>Cancelar</button>
        </div>
      </div>
    </Modal>
  );
}

/** Gestión de tipos de bebida (Quatro, Coca-Cola…): crear, renombrar, foto/GIF/video, reordenar y borrar. */
export default function TiposBebida({ tipos, recargar }) {
  const [editando, setEditando] = useState(/** @type {undefined|null|any} */ (undefined));
  const [enUso, setEnUso] = useState(/** @type {null|string} */ (null));

  async function mover(t, delta) {
    const ids = reordenar(tipos, t.id, delta);
    if (!ids) return;
    try { await api.put('/api/tipos-bebida/orden', { ids }); } catch (e) { toastError(e); }
    recargar();
  }

  async function borrar(t) {
    if (!confirm(`¿Eliminar el tipo "${t.nombre}"?\n\nSe borra definitivamente y no se puede deshacer.`)) return;
    try { await api.del(`/api/tipos-bebida/${t.id}`); setEnUso(null); exito('Tipo de bebida eliminado'); } catch (e) {
      if (e?.status === 409 && e.data?.code === 'EN_USO') setEnUso(e.message);
      else toastError(e);
    }
    recargar();
  }

  return (
    <div className="card scr" style={{ marginBottom: '1rem' }}>
      <h3>Tipos de bebida</h3>
      <p className="sm">Cada tipo (Quatro, Coca-Cola, Sprite…) agrupa los tamaños de una bebida y lleva una sola foto, GIF o video.</p>
      {enUso && <p role="alert" className="sm" style={{ color: '#c4161c', margin: '.5rem 0' }}>{enUso}</p>}
      <table>
        <tbody>
          {tipos.length ? tipos.map((t, i) => (
            <tr key={t.id}>
              <td style={{ width: 64 }}>{t.mediaUrl ? <Medio className="pim2" style={{ width: 44, height: 44 }} src={t.mediaUrl} tipo={t.mediaTipo} alt="" /> : '🥤'}</td>
              <td><b>{t.nombre}</b>{t.activo === false && <> <span className="bd">Inactivo</span></>}</td>
              <td>
                <button className="btn s y" aria-label={`Subir ${t.nombre}`} disabled={i === 0} onClick={() => mover(t, -1)}>↑</button>{' '}
                <button className="btn s y" aria-label={`Bajar ${t.nombre}`} disabled={i === tipos.length - 1} onClick={() => mover(t, 1)}>↓</button>{' '}
                <button className="btn s y" aria-label={`Editar ${t.nombre}`} onClick={() => setEditando(t)}>Editar</button>{' '}
                <button className="btn s" aria-label={`Eliminar ${t.nombre}`} onClick={() => borrar(t)}>Eliminar</button>
              </td>
            </tr>
          )) : <tr><td>Aún no hay tipos de bebida</td></tr>}
        </tbody>
      </table>
      <button className="btn" style={{ marginTop: '.8rem' }} onClick={() => setEditando(null)}>+ Nuevo tipo de bebida</button>
      {editando !== undefined && <TipoModal tipo={editando} onCerrar={() => setEditando(undefined)} onGuardado={() => { setEditando(undefined); recargar(); }} />}
    </div>
  );
}
