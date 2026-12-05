// Carga de GET /api/public/pizzas (tamaños, preparaciones y tipos activos) para armar pizzas combinadas.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { PIZZAS_VACIAS } from './pizza.js';

/** @returns {import('./pizza.js').DatosPizza} */
export function usePizzas() {
  const [datos, setDatos] = useState(PIZZAS_VACIAS);
  useEffect(() => {
    let vivo = true;
    api.get('/api/public/pizzas').then(r => {
      if (vivo && r && Array.isArray(r.preparaciones)) setDatos({ tamanos: r.tamanos || [], preparaciones: r.preparaciones, tipos: r.tipos || [] });
    }).catch(() => {});
    return () => { vivo = false; };
  }, []);
  return datos;
}
