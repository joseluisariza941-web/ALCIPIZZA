import { UNIDADES, etiquetaUnidad } from './unidades.js';

/** Selector de unidad con la lista común (und, g, kg, lb, Litros y ml). */
export default function SelectUnidad({ value, onChange, style, label = 'Unidad' }) {
  const conocida = UNIDADES.some(u => u.valor === value);
  return (
    <select aria-label={label} style={style} value={value ?? ''} onChange={onChange}>
      {/* Si el valor guardado no está en la lista, se muestra tal cual: nunca fingir otra unidad. */}
      {!conocida && <option value={value ?? ''}>{value ? etiquetaUnidad(value) : '—'}</option>}
      {UNIDADES.map(u => <option key={u.valor} value={u.valor}>{u.etiqueta}</option>)}
    </select>
  );
}
