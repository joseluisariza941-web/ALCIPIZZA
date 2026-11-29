// Lógica pura del formulario "Agregar medida…".
import { UNIDADES } from './unidades.js';

/**
 * Valida el formulario y arma el cuerpo de POST /api/unidades.
 * @param {{codigo:string, nombre:string, familia:string, propia?:string, factor:string}} f
 * @returns {{error:string} | {body:{codigo:string, nombre:string, familia:string, factor:number}}}
 */
export function validarMedida(f) {
  const nombre = f.nombre.trim(), codigo = f.codigo.trim();
  const familia = (f.familia === '__propia__' ? f.propia || '' : f.familia).trim().toLowerCase();
  const factor = f.factor === '' ? 1 : +f.factor;
  if (!nombre) return { error: 'Escribe el nombre de la medida' };
  if (!codigo) return { error: 'Escribe la abreviatura' };
  if (codigo.length > 10) return { error: 'La abreviatura admite hasta 10 caracteres' };
  if (UNIDADES.some(u => u.valor.toLowerCase() === codigo.toLowerCase())) return { error: `«${codigo}» ya es una medida básica` };
  if (!familia) return { error: 'Escribe el nombre de la familia' };
  if (!(factor > 0)) return { error: 'El factor debe ser mayor que 0' };
  return { body: { codigo, nombre, familia, factor } };
}
