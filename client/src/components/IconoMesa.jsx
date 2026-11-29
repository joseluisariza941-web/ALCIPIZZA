// Ícono de mesa con el color que cocina eligió para ese número.
import { colorMesa, mesaDe } from '../cliente/mesas.js';
import { usePublicConfig } from './ConfigContext.jsx';

/** @param {{ n: number|string, colores?: Record<string,string>|null, size?: string, decorativo?: boolean }} p */
export function IconoMesa({ n, colores, size = '1.25em', decorativo = false }) {
  const ctx = usePublicConfig();
  const color = colorMesa(n, colores ?? ctx.config.mesaColores);
  const a11y = decorativo ? { 'aria-hidden': true } : { role: 'img', 'aria-label': `Mesa ${n}` };
  return (
    <svg className="mesa-ico" {...a11y} data-color={color} viewBox="0 0 24 24" width={size} height={size}
      style={{ verticalAlign: '-.2em', marginRight: '.25em' }}>
      <ellipse cx="12" cy="9" rx="10" ry="4.5" fill={color} stroke="rgba(0,0,0,.35)" strokeWidth="1" />
      <path d="M6 12.5v8M18 12.5v8M12 13.5v7" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/** Destino de un pedido con el ícono de color si es una mesa. @param {{ destino?: string|null, mesa?: number|null }} p */
export function DestinoMesa({ destino, mesa }) {
  const n = mesaDe(destino, mesa);
  return <>{n ? <IconoMesa n={n} decorativo /> : null}{destino}</>;
}
