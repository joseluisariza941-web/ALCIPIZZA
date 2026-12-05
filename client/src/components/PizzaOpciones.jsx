// Opciones de una pizza al personalizarla: preparación ("1 Completa", "Mitad y mitad"…) y combinación de tipos.
// La usan el modal del cliente y el de la mesera: const pz = usePizza(plato, pizzas); <PizzaOpciones pz={pz} pizzas={pizzas} />
import { useState } from 'react';
import { PIZZAS_VACIAS, ingredientesUnion, preparacionPorDefecto } from '../cliente/pizza.js';

/**
 * Estado de la pizza que se está armando. Con "1 Completa" (un sabor) no hay combinación; con N > 1 sabores
 * el plato abierto ya viene marcado y se completan los N tipos distintos.
 * @param {{ id:number, nombre:string, esPizza?:boolean, ingredientes:string[] }} plato
 * @param {import('../cliente/pizza.js').DatosPizza} [pizzas]
 */
export function usePizza(plato, pizzas = PIZZAS_VACIAS) {
  const [prepId, setPrepId] = useState(/** @type {number|null} */ (null));
  const [otros, setOtros] = useState(/** @type {number[]} */ ([]));
  const esPizza = !!plato.esPizza;
  const prep = esPizza ? (pizzas.preparaciones.find(x => x.id === prepId) || preparacionPorDefecto(pizzas.preparaciones)) : null;
  const n = prep?.sabores || 1;
  const ids = n > 1 ? [plato.id, ...otros.slice(0, n - 1)] : [plato.id];
  const nombreDe = id => pizzas.tipos.find(t => t.platoId === id)?.nombre || (id === plato.id ? plato.nombre : '');
  return {
    esPizza, prep, n, ids, completo: ids.length === n,
    faltan: n - ids.length,
    ingredientes: esPizza ? ingredientesUnion(pizzas.tipos, ids, plato.ingredientes) : plato.ingredientes,
    sabores: ids.map(id => ({ platoId: id, nombre: nombreDe(id) })),
    elegirPrep: (/** @type {number} */ id) => { setPrepId(id); setOtros(o => o.slice(0, Math.max(0, (pizzas.preparaciones.find(x => x.id === id)?.sabores || 1) - 1))); },
    alternarTipo: (/** @type {number} */ id) => setOtros(o => (o.includes(id) ? o.filter(x => x !== id) : o.length < n - 1 ? [...o, id] : o)),
  };
}

/** @param {{ pz: ReturnType<typeof usePizza>, pizzas: import('../cliente/pizza.js').DatosPizza, plato: {id:number} }} p */
export default function PizzaOpciones({ pz, pizzas, plato }) {
  if (!pz.esPizza || !pizzas.preparaciones.length) return null;
  return (
    <>
      <label>Elegir preparación</label>
      <div className="row">
        {pizzas.preparaciones.map(x => (
          <button key={x.id} type="button" className={'chip pz' + (x.id === pz.prep?.id ? ' on' : '')} aria-pressed={x.id === pz.prep?.id}
            onClick={() => pz.elegirPrep(x.id)}>{x.nombre}</button>
        ))}
      </div>
      {pz.n > 1 && <>
        <label>Elige tu combinación <small>({pz.ids.length} de {pz.n}{pz.faltan > 0 ? ` · faltan ${pz.faltan}` : ''})</small></label>
        <div className="row">
          {pizzas.tipos.map(t => {
            const marcado = pz.ids.includes(t.platoId);
            const fijo = t.platoId === plato.id;
            return (
              <button key={t.platoId} type="button" className={'chip pz' + (marcado ? ' on' : '')} aria-pressed={marcado}
                disabled={fijo || (!marcado && pz.completo)} onClick={() => pz.alternarTipo(t.platoId)}>{t.nombre}</button>
            );
          })}
        </div>
      </>}
    </>
  );
}
