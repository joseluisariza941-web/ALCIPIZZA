import { useState } from 'react';
import Modal from '../components/Modal.jsx';

const PELIGRO = { background: '#c4161c', color: '#fff' };

/**
 * Ventana que exige escribir BORRAR antes de una acción que borra de verdad.
 * `onConfirmar` hace el trabajo (async); si lanza, la ventana sigue abierta.
 * @param {{ titulo: string, boton: string, children: import('react').ReactNode, onConfirmar: () => Promise<void>, onCerrar: () => void }} p
 */
export default function ConfirmarBorrar({ titulo, boton, children, onConfirmar, onCerrar }) {
  const [txt, setTxt] = useState('');
  const [enviando, setEnviando] = useState(false);
  async function enviar() {
    setEnviando(true);
    try { await onConfirmar(); } finally { setEnviando(false); }
  }
  return (
    <Modal>
      <div className="card" role="dialog" aria-label={titulo}>
        <h3>{titulo}</h3>
        {children}
        <label>Escribe BORRAR para confirmar<input value={txt} onChange={e => setTxt(e.target.value)} /></label>
        <div className="row" style={{ marginTop: '.8rem' }}>
          <button className="btn s y" onClick={onCerrar}>Cancelar</button>
          <button className="btn s" style={PELIGRO} disabled={txt !== 'BORRAR' || enviando} onClick={enviar}>{boton}</button>
        </div>
      </div>
    </Modal>
  );
}
