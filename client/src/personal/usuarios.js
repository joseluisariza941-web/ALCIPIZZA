// Lógica pura del panel de desarrollador.
import { MIN_CLAVE } from './login.js';

const ANIO = 365 * 864e5;

/** Partes de una fecha en la zona de Bogotá (la misma que usa el servidor). */
const partesBogota = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit',
});

/** Fecha "AAAA-MM-DD" en hora de Bogotá, sin corrimientos por la zona del navegador. */
export function fechaBogota(ms) {
  const p = Object.fromEntries(partesBogota.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/**
 * Fecha para un <input type="date">: si ya viene "AAAA-MM-DD" se devuelve igual (sin que el
 * navegador la corra un día por UTC); si es ISO completo se convierte a la fecha de Bogotá.
 * @param {string|null|undefined} iso
 */
export function fechaInput(iso) {
  if (!iso) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? '' : fechaBogota(ms);
}

/**
 * Valida un acceso nuevo (cocina o mesera).
 * @param {{nombre:string, usuario:string, clave:string}} f @param {string[]} [existentes] usuarios ya creados
 * @returns {string|null}
 */
export function validarNuevoUsuario({ nombre, usuario, clave }, existentes = []) {
  const u = (usuario || '').trim().toLowerCase();
  if (!(nombre || '').trim() || !u || !clave || existentes.includes(u)) return 'Datos incompletos o usuario repetido';
  if (clave.length < MIN_CLAVE) return `La contraseña debe tener al menos ${MIN_CLAVE} caracteres`;
  return null;
}

/**
 * "Activar / renovar 1 año": un año desde hoy o desde el vencimiento si aún no llega.
 * Devuelve "AAAA-MM-DD" (lo que espera `PUT /api/suscripcion`).
 * @param {string|null} hasta @param {number} [ahora]
 */
export function renovarHasta(hasta, ahora = Date.now()) {
  const base = fechaInput(hasta);
  const vence = base ? Date.parse(`${base}T12:00:00-05:00`) : 0; // mediodía de Bogotá: evita bordes de medianoche
  return fechaBogota(Math.max(ahora, vence || 0) + ANIO);
}

/** Activa si está encendida y el día de vencimiento (incluido) no pasó en Bogotá. @param {{activa:boolean, hasta:string|null}} s */
export const suscripcionActiva = (s, ahora = Date.now()) =>
  !!s?.activa && !!s.hasta && fechaBogota(ahora) <= fechaInput(s.hasta);
