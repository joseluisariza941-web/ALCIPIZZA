// Combos para pedir como un plato: lo usan el cliente (web) y la mesera.
import Medio from './Medio.jsx';
import { lineasCombo, pesos } from '../cliente/formato.js';

/** @param {{ combos: any[], onAgregar: (combo:any)=>void }} p */
export default function CombosMenu({ combos, onAgregar }) {
  if (!combos?.length) return null;
  return (
    <section className="combos" aria-label="Combos">
      <h2 className="ctit">🎁 Combos</h2>
      <div className="grid">
        {combos.map(c => (
          <div className="card combo" key={c.id}>
            {c.mediaUrl ? <Medio className="pim pim-combo" src={c.mediaUrl} tipo={c.mediaTipo} alt={c.nombre} /> : <div className="em">🎁</div>}
            <h3>{c.nombre}</h3>
            {c.descripcion && <p className="sm">{c.descripcion}</p>}
            <ul className="lcombo">{lineasCombo(c.componentes).map(l => <li key={l}>{l}</li>)}</ul>
            <p className="pr">
              {c.ahorro > 0 && <><s>{pesos(c.precioNormal)}</s>{' '}</>}{pesos(c.precio)}
            </p>
            {c.ahorro > 0 && <span className="bd on">Ahorras {pesos(c.ahorro)}</span>}
            {c.fechaLimite && <p className="sm">Hasta el {c.fechaLimite}</p>}
            <button className="btn s" onClick={() => onAgregar(c)}>Agregar combo</button>
          </div>
        ))}
      </div>
    </section>
  );
}
