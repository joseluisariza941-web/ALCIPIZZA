import { useState } from 'react';
import { createPortal } from 'react-dom';
import { BASE_FAMILIA, FAMILIAS, crearMedida } from './unidades.js';
import { validarMedida } from './medidas.js';
import { aviso, exito, toastError } from './toast.js';

const VACIA = { codigo: '', nombre: '', familia: 'und', propia: '', factor: '1' };

/**
 * Formulario "Agregar medida…": nombre, abreviatura, familia (conteo, masa, volumen o propia) y factor.
 * @param {{ onCerrar: () => void, onCreada: (u:any) => void }} p
 */
export default function MedidaModal({ onCerrar, onCreada }) {
  const [f, setF] = useState(VACIA);
  const [enviando, setEnviando] = useState(false);
  const set = k => e => setF(s => ({ ...s, [k]: e.target.value }));
  const propia = f.familia === '__propia__';
  const base = BASE_FAMILIA[f.familia];

  async function guardar() {
    const r = validarMedida(f);
    if ('error' in r) return aviso(r.error);
    setEnviando(true);
    try {
      const u = await crearMedida(r.body);
      exito('Medida agregada');
      onCreada(u);
    } catch (e) { toastError(e); } finally { setEnviando(false); }
  }

  return createPortal(
    <div className="md" role="dialog" aria-label="Agregar medida">
      <div className="card" style={{ maxWidth: 420, width: '92%' }}>
        <h2>Agregar medida</h2>
        <label>Nombre<input value={f.nombre} placeholder="Ej: Cucharada" onChange={set('nombre')} /></label>
        <label>Abreviatura<input value={f.codigo} maxLength={10} placeholder="Ej: cda" onChange={set('codigo')} /></label>
        <label>Familia
          <select value={f.familia} onChange={set('familia')}>
            {FAMILIAS.map(x => <option key={x.valor} value={x.valor}>{x.etiqueta}</option>)}
            <option value="__propia__">Otra familia (propia)…</option>
          </select>
        </label>
        {propia && <label>Nombre de la familia<input value={f.propia} placeholder="Ej: porciones" onChange={set('propia')} /></label>}
        <label>{base ? `Equivale a cuántos ${base}` : 'Factor frente a la unidad base de la familia'}
          <input type="number" step="any" min="0" value={f.factor} onChange={set('factor')} />
        </label>
        <p className="sm">Solo se convierte entre medidas de la misma familia. Puedes eliminarla después si no la usa nada.</p>
        <div className="row" style={{ marginTop: '1rem' }}>
          <button className="btn" disabled={enviando} onClick={guardar}>Guardar medida</button>
          <button className="btn y" onClick={onCerrar}>Cancelar</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
