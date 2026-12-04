import { useState } from 'react';
import { api } from '../api.js';
import { textoEliminar } from './util.js';
import MedidaModal from './MedidaModal.jsx';
import { recargarUnidades, usePropias } from './unidades.js';
import { exito, toastError } from './toast.js';

/** Medidas personalizadas del negocio: se agregan y se eliminan (si no están en uso). */
export default function MedidasPropias() {
  const lista = usePropias();
  const [creando, setCreando] = useState(false);

  async function eliminar(u) {
    if (!confirm(textoEliminar(`la medida ${u.nombre} (${u.codigo})`))) return;
    try { await api.del(`/api/unidades/${u.id}`); exito('Medida eliminada'); } catch (e) { toastError(e); }
    await recargarUnidades();
  }

  return (
    <div className="card scr" style={{ marginBottom: '1rem' }}>
      <h3>Medidas personalizadas</h3>
      <p className="sm">Además de und, g, kg, lb, Litros y ml. Aparecen en todas las listas de unidades.</p>
      <table>
        <tbody>
          {lista.length ? lista.map(u => (
            <tr key={u.id}>
              <td><b>{u.nombre}</b> ({u.codigo})</td>
              <td className="sm">{u.familia} · factor {u.factor}</td>
              <td><button className="btn s" aria-label={`Eliminar ${u.nombre}`} onClick={() => eliminar(u)}>Eliminar</button></td>
            </tr>
          )) : <tr><td colSpan={3}>Aún no hay medidas personalizadas</td></tr>}
        </tbody>
      </table>
      <div className="row" style={{ marginTop: '.6rem' }}>
        <button className="btn s y" onClick={() => setCreando(true)}>Agregar medida…</button>
      </div>
      {creando && <MedidaModal onCerrar={() => setCreando(false)} onCreada={() => setCreando(false)} />}
    </div>
  );
}
