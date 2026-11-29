import { useState } from 'react';
import { api } from '../api.js';
import FiltroEliminados from './FiltroEliminados.jsx';
import MedidaModal from './MedidaModal.jsx';
import { recargarUnidades, usePropias } from './unidades.js';
import { exito, toastError } from './toast.js';

/** Medidas personalizadas del negocio: se agregan, se archivan y se restauran (nunca se borran). */
export default function MedidasPropias() {
  const lista = usePropias();
  const [creando, setCreando] = useState(false);
  const [version, setVersion] = useState(0);

  async function archivar(u) {
    if (!confirm(`¿Archivar la medida ${u.nombre} (${u.codigo})?\n\nDeja de ofrecerse en las listas y se puede restaurar desde "Ver medidas archivadas". Lo ya registrado con ella no se toca.`)) return;
    try { await api.del(`/api/unidades/${u.id}`); exito('Medida archivada'); } catch (e) { toastError(e); }
    await recargarUnidades();
    setVersion(v => v + 1);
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
              <td><button className="btn s" aria-label={`Archivar ${u.nombre}`} onClick={() => archivar(u)}>Archivar</button></td>
            </tr>
          )) : <tr><td colSpan={3}>Aún no hay medidas personalizadas</td></tr>}
        </tbody>
      </table>
      <div className="row" style={{ marginTop: '.6rem' }}>
        <button className="btn s y" onClick={() => setCreando(true)}>Agregar medida…</button>
      </div>
      <FiltroEliminados ruta="/api/unidades" etiqueta="Ver medidas archivadas" version={version}
        nombre={u => `${u.nombre} (${u.codigo})`} onRestaurado={recargarUnidades} />
      {creando && <MedidaModal onCerrar={() => setCreando(false)} onCreada={() => setCreando(false)} />}
    </div>
  );
}
