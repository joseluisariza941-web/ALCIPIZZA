import { useEffect, useState } from 'react';
import MedidaModal from './MedidaModal.jsx';
import { cargarUnidades, etiquetaUnidad, useUnidades } from './unidades.js';

const NUEVA = '__nueva__';

/**
 * Selector de unidad: las básicas (und, g, kg, lb, Litros y ml), las medidas personalizadas del negocio
 * y la opción "Agregar medida…" para crear otra.
 */
export default function SelectUnidad({ value, onChange, style, label = 'Unidad' }) {
  const lista = useUnidades();
  const [creando, setCreando] = useState(false);
  useEffect(() => { cargarUnidades(); }, []);
  const conocida = lista.some(u => u.valor === value);
  return (
    <>
      <select aria-label={label} style={style} value={value ?? ''}
        onChange={e => (e.target.value === NUEVA ? setCreando(true) : onChange(e))}>
        {/* Si el valor guardado no está en la lista (p. ej. una medida que ya no existe), se muestra tal cual: nunca fingir otra unidad. */}
        {!conocida && <option value={value ?? ''}>{value ? etiquetaUnidad(value) : '—'}</option>}
        {lista.map(u => <option key={u.valor} value={u.valor} title={u.titulo}>{u.etiqueta}</option>)}
        <option value={NUEVA}>Agregar medida…</option>
      </select>
      {creando && <MedidaModal onCerrar={() => setCreando(false)} onCreada={u => { setCreando(false); onChange({ target: { value: u.codigo } }); }} />}
    </>
  );
}
