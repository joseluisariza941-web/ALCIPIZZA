// Unidades de medida: el valor es el código que usa el servidor (Servicios/Unidades.php).
// Básicas: und, g, kg, lb, Litros y ml. Se suman las medidas personalizadas que crea el negocio
// ("Agregar medida…"), que llegan de GET /api/unidades y se guardan en la base.
import { useSyncExternalStore } from 'react';
import { api } from '../api.js';

/** Unidades básicas en el orden en que se muestran. */
export const UNIDADES = [
  { valor: 'und', etiqueta: 'und' },
  { valor: 'g', etiqueta: 'g' },
  { valor: 'kg', etiqueta: 'kg' },
  { valor: 'lb', etiqueta: 'lb' },
  { valor: 'L', etiqueta: 'Litros' },
  { valor: 'ml', etiqueta: 'ml' },
];

/** Familia y factor a la unidad base de la familia (und, g o ml) de cada unidad básica. */
const FAMILIA = { und: 'und', g: 'masa', kg: 'masa', lb: 'masa', ml: 'volumen', L: 'volumen' };
const FACTOR = { und: 1, g: 1, kg: 1000, lb: 453.592, ml: 1, L: 1000 };

/** Familias que ofrece el formulario de "Agregar medida…" (además de una propia). */
export const FAMILIAS = [
  { valor: 'und', etiqueta: 'Conteo (unidades)' },
  { valor: 'masa', etiqueta: 'Masa (peso)' },
  { valor: 'volumen', etiqueta: 'Volumen' },
];
/** Base de cada familia, para explicar el factor. */
export const BASE_FAMILIA = { und: 'und', masa: 'g', volumen: 'ml' };

/* ---------- Medidas personalizadas (registro compartido) ---------- */

/** @type {{id:number, codigo:string, nombre:string, familia:string, factor:number, eliminadoEn?:string}[]} */
let propias = [];
let cargadas = false;
let pendiente = /** @type {Promise<void>|null} */ (null);
const oyentes = new Set();
const avisar = () => oyentes.forEach(f => f());

/** Reemplaza las medidas personalizadas conocidas (activas). */
export function fijarPropias(lista) {
  propias = (lista || []).filter(u => u && u.base !== true && u.id != null);
  cargadas = true;
  avisar();
}

/** Medidas personalizadas activas conocidas. */
export const medidasPropias = () => propias;

/** Vuelve a leer la lista de la API. Sin permiso o sin red, se queda con lo que había. */
export function recargarUnidades() {
  pendiente ??= api.get('/api/unidades')
    .then(fijarPropias)
    .catch(() => { cargadas = true; })
    .finally(() => { pendiente = null; });
  return pendiente;
}

/** Carga la lista una sola vez (los selectores la piden al montarse). */
export function cargarUnidades() {
  return cargadas ? Promise.resolve() : recargarUnidades();
}

/** Crea una medida personalizada y la agrega a la lista. @returns {Promise<any>} la medida creada */
export async function crearMedida(cuerpo) {
  const u = await api.post('/api/unidades', cuerpo);
  await recargarUnidades();
  return u;
}

/** Solo para pruebas: olvida las medidas cargadas. */
export function reiniciarUnidades() {
  propias = []; cargadas = false; pendiente = null; avisar();
}

/** Medidas personalizadas activas; el componente se vuelve a dibujar cuando cambian. */
export function usePropias() {
  return useSyncExternalStore(
    f => { oyentes.add(f); return () => oyentes.delete(f); },
    () => propias,
  );
}

/** Lista de unidades (básicas + personalizadas) que se re-renderiza cuando cambian. */
export function useUnidades() {
  usePropias();
  return listaUnidades();
}

/** Unidades en el orden en que se muestran: las básicas y luego las personalizadas. */
export const listaUnidades = () => [
  ...UNIDADES,
  ...propias.map(u => ({ valor: u.codigo, etiqueta: u.codigo, titulo: u.nombre })),
];

/* ---------- Familias y conversión ---------- */

/** Familia de una unidad (und, masa, volumen o una propia) o undefined si no se conoce. */
export const familiaUnidad = u => FAMILIA[u] ?? propias.find(p => p.codigo === u)?.familia;

/** Cuántas unidades base de su familia vale 1 de esta. */
export const factorUnidad = u => FACTOR[u] ?? propias.find(p => p.codigo === u)?.factor;

/** Texto de una unidad para mostrar. */
export const etiquetaUnidad = u => UNIDADES.find(x => x.valor === u)?.etiqueta ?? u;

/** ¿Se puede pasar de una unidad a otra? (misma familia: unidades, masa, volumen o una propia). */
export const unidadesCompatibles = (a, b) => familiaUnidad(a) !== undefined && familiaUnidad(a) === familiaUnidad(b);

/** Convierte una cantidad de la unidad a a la b. Si no son compatibles, la devuelve igual. */
export function convertir(cantidad, a, b) {
  if (!a || !b || a === b || !unidadesCompatibles(a, b)) return cantidad;
  return (cantidad * factorUnidad(a)) / factorUnidad(b);
}
