import { useEffect, useState } from 'react';
import { api } from '../api.js';
import Modal from '../components/Modal.jsx';
import { useCarga } from './hooks.js';
import { resumenPagos, validarCobro } from './cobro.js';
import { money } from './util.js';
import { aviso, exito, toastError } from './toast.js';

/**
 * Cobro de una factura pendiente con uno o varios métodos de pago.
 * La suma de los montos debe igualar el total: si no, "Confirmar pago" queda deshabilitado y se dice cuánto falta o sobra.
 * @param {{ pedido: any, onCerrar: () => void, onCobrado: (p:any) => void }} p
 */
export default function CobroFactura({ pedido, onCerrar, onCobrado }) {
  const mp = useCarga('/api/metodos-pago', /** @type {any[]} */ ([]));
  const metodos = mp.data.filter(m => m.activo !== false);
  const [filas, setFilas] = useState(() => [{ metodo: '', monto: String(pedido.total) }]);
  const [enviando, setEnviando] = useState(false);
  // Si el cliente eligió un método al pedir y sigue activo, queda preseleccionado.
  const elegido = pedido.metodoPago?.codigo;
  useEffect(() => {
    if (elegido && mp.data.some(m => m.codigo === elegido && m.activo !== false)) setFilas(s => (s.length === 1 && !s[0].metodo ? [{ ...s[0], metodo: elegido }] : s));
  }, [elegido, mp.data]);
  const res = resumenPagos(pedido.total, filas);
  const cambiar = (i, k, v) => setFilas(s => s.map((f, j) => (j === i ? { ...f, [k]: v } : f)));
  const libres = metodos.filter(m => !filas.some(f => f.metodo === m.codigo));
  const valido = !('error' in validarCobro(pedido.total, filas));

  function agregar() {
    setFilas(s => [...s, { metodo: '', monto: res.diferencia > 0 ? String(res.diferencia) : '' }]);
  }

  async function confirmar() {
    const r = validarCobro(pedido.total, filas);
    if ('error' in r) return aviso(r.error);
    setEnviando(true);
    try {
      const p = await api.post(`/api/pedidos/${pedido.id}/pago`, r.body);
      exito('Pago confirmado');
      onCobrado(p);
    } catch (e) { toastError(e); } finally { setEnviando(false); }
  }

  return (
    <Modal>
      <div className="card" role="dialog" aria-label="Confirmar pago" style={{ maxWidth: 520, width: '92%', maxHeight: '92vh', overflow: 'auto' }}>
        <h3>Confirmar pago · Pedido #{pedido.id}</h3>
        <p>Total a cobrar: <b>{money(pedido.total)}</b></p>
        <p className="sm">Puedes dividir el cobro entre varios métodos de pago; la suma debe ser igual al total.</p>
        {filas.map((f, i) => (
          <div className="fg" key={i}>
            <select aria-label={`Método de pago ${i + 1}`} value={f.metodo} onChange={e => cambiar(i, 'metodo', e.target.value)}>
              <option value="">Método…</option>
              {metodos.filter(m => m.codigo === f.metodo || libres.includes(m)).map(m => <option key={m.codigo} value={m.codigo}>{m.nombre}</option>)}
            </select>
            <input type="number" min="0" step="any" placeholder="Monto" aria-label={`Monto ${i + 1}`} value={f.monto} onChange={e => cambiar(i, 'monto', e.target.value)} />
            {filas.length > 1 && <button className="btn s" aria-label={`Quitar método ${i + 1}`} onClick={() => setFilas(s => s.filter((_, j) => j !== i))}>✕</button>}
          </div>
        ))}
        <button className="btn s y" style={{ marginTop: '.5rem' }} disabled={!libres.length} onClick={agregar}>+ Agregar método</button>
        <p role="status" style={{ margin: '.8rem 0', color: res.cuadra ? '#168a2e' : '#c4161c' }}>
          <b>Suma: {money(res.suma)}</b> · {res.texto}
        </p>
        <div className="row">
          <button className="btn s y" onClick={onCerrar}>Cancelar</button>
          <button className="btn s" disabled={!valido || enviando} onClick={confirmar}>Confirmar pago</button>
        </div>
      </div>
    </Modal>
  );
}
