import { afterEach, describe, expect, it } from 'vitest';
import { fechaBogota, fechaInput, renovarHasta, suscripcionActiva } from './usuarios.js';

const TZ0 = process.env.TZ;
afterEach(() => { if (TZ0 === undefined) delete process.env.TZ; else process.env.TZ = TZ0; });

const ZONAS = ['America/Bogota', 'UTC', 'Asia/Tokyo', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Europe/Madrid'];

describe('fecha de suscripción en cualquier zona horaria', () => {
  it.each(ZONAS)('fechaInput y renovarHasta son estables en %s', zona => {
    process.env.TZ = zona;
    expect(fechaInput('2027-12-31')).toBe('2027-12-31');
    expect(fechaInput('2027-01-01')).toBe('2027-01-01');
    expect(fechaInput('2027-12-31T05:00:00.000Z')).toBe('2027-12-31');
    expect(fechaInput('2027-12-31T04:59:59.000Z')).toBe('2027-12-30'); // aún es el 30 en Bogotá
    expect(fechaInput('')).toBe('');
    expect(fechaInput('basura')).toBe('');
    expect(fechaInput('31/12/2027')).toBe('');
    const ahora = Date.parse('2026-01-15T12:00:00Z');
    expect(renovarHasta('2025-06-01', ahora)).toBe('2027-01-15');
    expect(renovarHasta('2026-03-01', ahora)).toBe('2027-03-01');
    expect(renovarHasta(null, ahora)).toBe('2027-01-15');
  });
  it.each(ZONAS)('el valor del input siempre es AAAA-MM-DD en %s', zona => {
    process.env.TZ = zona;
    for (const ms of [Date.parse('2026-11-28T03:00:00Z'), Date.parse('2026-11-28T05:00:00Z'), Date.parse('2026-12-31T23:59:00-05:00')]) {
      expect(fechaBogota(ms)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(fechaBogota(Date.parse('2026-12-31T23:59:00-05:00'))).toBe('2026-12-31');
    expect(fechaBogota(Date.parse('2026-11-28T03:00:00Z'))).toBe('2026-11-27'); // 22:00 en Bogotá
  });
  it('la suscripción está activa el mismo día de vencimiento en hora de Bogotá', () => {
    const ahora = Date.parse('2026-12-31T23:30:00-05:00');
    expect(suscripcionActiva({ activa: true, hasta: '2026-12-31' }, ahora)).toBe(true);
    expect(suscripcionActiva({ activa: true, hasta: '2026-12-30' }, ahora)).toBe(false);
  });
});
