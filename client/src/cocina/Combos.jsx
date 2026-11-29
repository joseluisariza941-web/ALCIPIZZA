import { useState } from 'react';
import { api } from '../api.js';
import Modal from '../components/Modal.jsx';
import Media from '../components/Media.jsx';
import CampoMedia from './CampoMedia.jsx';
import FiltroEliminados, { textoOcultar } from './FiltroEliminados.jsx';
import { useCarga } from './hooks.js';
import { aFormCombo, comboBody, comboVacio, errorCombo, lineaVacia, precioNormal } from './combos.js';
import { aviso, exito, toastError } from './toast.js';
import { lineasCombo, pesos } from '../cliente/formato.js';

/** Formulario de un combo (nuevo o existente). */
function Formulario({ combo, platos, onCerrar, onGuardado }) {
  const [f, setF] = useState(() => (combo ? aFormCombo(combo) : comboVacio()));
  const campo = (k, v) => setF({ ...f, [k]: v });
  const linea = (i, k, v) => campo('platos', f.platos.map((l, j) => (j !== i ? l : { ...l, [k]: v, ...(k === 'platoId' ? { varianteId: '' } : {}) })));
  const error = errorCombo(f);
  const normal = precioNormal(f, platos);

  async function guardar() {
    if (error) return aviso(error);
    try {
      if (combo) await api.put(`/api/combos/${combo.id}`, comboBody(f));
      else await api.post('/api/combos', comboBody(f));
      exito('✅ Combo guardado');
      onGuardado();
    } catch (e) { toastError(e); }
  }

  return (
    <Modal>
      <div className="card scr" role="dialog" aria-label={combo ? 'Editar combo' : 'Nuevo combo'}>
        <h3>{combo ? 'Editar combo' : 'Nuevo combo'}</h3>
        <label>Nombre<input value={f.nombre} maxLength={80} onChange={e => campo('nombre', e.target.value)} /></label>
        <label>Descripción (opcional)<input value={f.descripcion} maxLength={300} onChange={e => campo('descripcion', e.target.value)} /></label>
        <p className="sm" style={{ marginTop: '.6rem' }}>Platos del combo</p>
        {f.platos.map((l, i) => {
          const p = platos.find(x => x.id === Number(l.platoId));
          return (
            <div className="fg" key={i}>
              <label>Plato
                <select value={l.platoId} onChange={e => linea(i, 'platoId', e.target.value)} aria-label={`Plato ${i + 1}`}>
                  <option value="">Elige un plato</option>
                  {platos.map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}
                </select>
              </label>
              <label>Tamaño
                <select value={l.varianteId} onChange={e => linea(i, 'varianteId', e.target.value)} aria-label={`Tamaño ${i + 1}`}>
                  <option value="">Elige el tamaño</option>
                  {(p?.variantes || []).map(v => <option key={v.id} value={v.id}>{v.nombre} · {pesos(v.precio)}</option>)}
                </select>
              </label>
              <label>Cantidad
                <input type="number" min={1} max={20} value={l.cantidad} aria-label={`Cantidad ${i + 1}`} onChange={e => linea(i, 'cantidad', e.target.value)} />
              </label>
              {f.platos.length > 1 && <button type="button" className="btn s y" onClick={() => campo('platos', f.platos.filter((_, j) => j !== i))}>Quitar</button>}
            </div>
          );
        })}
        <button type="button" className="btn s y" onClick={() => campo('platos', [...f.platos, lineaVacia()])}>+ Agregar plato</button>
        <label>Precio del combo ($)<input type="number" min={0} value={f.precio} onChange={e => campo('precio', e.target.value)} /></label>
        {normal > 0 && <p className="sm">Por separado costaría {pesos(normal)}{Number(f.precio) > 0 && normal > Number(f.precio) ? ` · el cliente ahorra ${pesos(normal - Number(f.precio))}` : ''}</p>}
        <label>Fecha límite (opcional)<input type="date" value={f.fechaLimite} onChange={e => campo('fechaLimite', e.target.value)} /></label>
        <p className="sm">Pasada esa fecha el combo se desactiva solo.</p>
        <CampoMedia valor={f.media} actual={combo ? { url: combo.mediaUrl, tipo: combo.mediaTipo } : undefined} onCambio={v => campo('media', v)} />
        <label style={{ margin: '.6rem 0' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={f.activo} onChange={e => campo('activo', e.target.checked)} /> Activo
        </label>
        {error && <p className="sm">{error}</p>}
        <div className="row">
          <button className="btn s y" onClick={onCerrar}>Cancelar</button>
          <button className="btn s" onClick={guardar}>Guardar</button>
        </div>
      </div>
    </Modal>
  );
}

/** Sección Combos de Promociones: lista, formulario, eliminar (archivar) y restaurar. */
export default function Combos() {
  const [editando, setEditando] = useState(/** @type {undefined|null|any} */ (undefined));
  const r = useCarga('/api/combos', /** @type {any[]} */ ([]));
  const pl = useCarga('/api/admin/platos', /** @type {any[]} */ ([]));
  const [version, setVersion] = useState(0);

  async function eliminar(c) {
    if (!confirm(textoOcultar(`el combo ${c.nombre}`))) return;
    try { await api.del(`/api/combos/${c.id}`); exito('Combo eliminado'); } catch (e) { toastError(e); }
    r.recargar();
    setVersion(v => v + 1);
  }

  return (
    <>
      <h3>Combos</h3>
      <div className="card scr" style={{ margin: '1rem 0' }}>
        <table>
          <tbody>
            {r.data.length ? r.data.map(c => (
              <tr key={c.id}>
                <td style={{ width: 90 }}>{c.mediaUrl ? <Media url={c.mediaUrl} tipo={c.mediaTipo} alt={c.nombre} className="pim2" /> : <span className="em">🎁</span>}</td>
                <td>
                  <b>{c.nombre}</b>{' '}
                  <span className="bd">{!c.activo ? 'Inactivo' : !c.vigente ? 'Vencido' : 'Activo'}</span>
                  <div className="sm">{lineasCombo(c.componentes).join(' + ')}</div>
                  <div className="sm">{pesos(c.precio)}{c.ahorro > 0 ? ` · ahorra ${pesos(c.ahorro)}` : ''}{c.fechaLimite ? ` · hasta ${c.fechaLimite}` : ''}</div>
                </td>
                <td>
                  <button className="btn s y" onClick={() => setEditando(c)}>Editar</button>{' '}
                  <button className="btn s" onClick={() => eliminar(c)}>Eliminar</button>
                </td>
              </tr>
            )) : <tr><td>{r.cargando ? 'Cargando…' : 'Aún no hay combos'}</td></tr>}
          </tbody>
        </table>
      </div>
      <button className="btn" onClick={() => setEditando(null)}>+ Nuevo combo</button>
      <FiltroEliminados ruta="/api/combos" nombre={c => c.nombre} etiqueta="Ver combos eliminados" version={version} onRestaurado={r.recargar} />
      {editando !== undefined && (
        <Formulario combo={editando} platos={pl.data}
          onCerrar={() => setEditando(undefined)} onGuardado={() => { setEditando(undefined); r.recargar(); }} />
      )}
    </>
  );
}
