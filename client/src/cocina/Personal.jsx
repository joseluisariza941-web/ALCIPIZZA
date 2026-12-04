import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useCarga } from './hooks.js';
import { fd, textoEliminar } from './util.js';
import { validarCambioMesera, validarMesera } from './personal.js';
import { toast, toastError } from './toast.js';

const VACIA = { nombre: '', usuario: '', clave: '' };

/** Fila de una mesera: nombre y usuario editables, clave nueva opcional (nunca se muestra la actual). */
function Fila({ m, onCambio, onQuitar }) {
  const [clave, setClave] = useState('');
  const cambiar = (campo, v) => { if (campo === 'clave' ? v : v !== m[campo]) onCambio(m, campo, v, () => setClave('')); };
  return (
    <tr>
      <td><input key={m.nombre} defaultValue={m.nombre} aria-label="Nombre" onBlur={e => cambiar('nombre', e.target.value)} />{m.rol === 'ayudante' && <span className="bd">Ayudante</span>}</td>
      <td><input key={m.usuario} defaultValue={m.usuario} aria-label="Usuario" onBlur={e => cambiar('usuario', e.target.value)} /></td>
      <td>
        <input type="password" autoComplete="new-password" value={clave} placeholder="Nueva contraseña" aria-label={`Nueva contraseña de ${m.nombre}`}
          onChange={e => setClave(e.target.value)} onBlur={e => cambiar('clave', e.target.value)} />
      </td>
      <td><button className="btn s" onClick={() => onQuitar(m)}>Eliminar</button></td>
    </tr>
  );
}

/** Pestaña Personal: meseras (/api/usuarios) y bitácora (ku original). */
export default function Personal() {
  const { user } = useAuth() || {};
  const esSuper = user?.rol === 'superadmin';
  const [rol, setRol] = useState('mesera');
  const us = useCarga('/api/usuarios', /** @type {any[]} */ ([]));
  const bi = useCarga('/api/bitacora?limit=200', /** @type {any[]} */ ([]));
  const meseras = us.data.filter(u => u.rol === 'mesera' || u.rol === 'ayudante');
  const [f, setF] = useState(VACIA);
  const recargar = () => { us.recargar(); bi.recargar(); };

  async function crear() {
    const r = validarMesera(f, us.data, rol);
    if (r.error) return toast(r.error);
    try { await api.post('/api/usuarios', r.body); setF(VACIA); } catch (e) { toastError(e); }
    recargar();
  }
  async function cambiar(m, campo, v, limpiar) {
    const r = validarCambioMesera(m, campo, v, us.data);
    if (r.error) { toast(r.error); return us.recargar(); }
    try { await api.put(`/api/usuarios/${m.id}`, r.body); toast('Guardado'); limpiar(); } catch (e) { toastError(e); }
    recargar();
  }
  async function quitar(m) {
    if (!confirm(textoEliminar(`a ${m.nombre}`))) return;
    try { await api.del(`/api/usuarios/${m.id}`); } catch (e) { toastError(e); }
    recargar();
  }
  const campo = k => ({ value: f[k], onChange: e => setF({ ...f, [k]: e.target.value }) });

  return (
    <>
      <div className="card" style={{ margin: '1rem 0' }}>
        <h3>Meseras y ayudantes</h3>
        <table>
          <tbody>{meseras.map(m => <Fila key={m.id} m={m} onCambio={cambiar} onQuitar={quitar} />)}</tbody>
        </table>
        <div className="fg">
          <input placeholder="Nombre" {...campo('nombre')} />
          <input placeholder="Usuario" {...campo('usuario')} />
          <input type="password" autoComplete="new-password" placeholder="Contraseña" {...campo('clave')} />
          <select aria-label="Rol" value={rol} onChange={e => setRol(e.target.value)}>
            <option value="mesera">Mesera</option>
            <option value="ayudante">Ayudante de cocina</option>
            {esSuper && <>
              <option value="cocina">Cocina</option>
              <option value="dev">Desarrollador</option>
              <option value="superadmin">Superadmin</option>
            </>}
          </select>
          <button className="btn" onClick={crear}>{rol === 'mesera' ? 'Agregar mesera' : rol === 'ayudante' ? 'Agregar ayudante' : 'Agregar usuario'}</button>
        </div>
      </div>
      <h2>Ingresos y acciones del personal</h2>
      <div className="card scr" style={{ marginTop: '1rem' }}>
        <table>
          <thead><tr><th>Fecha y hora</th><th>Persona</th><th>Acción</th></tr></thead>
          <tbody>
            {bi.data.length
              ? bi.data.map(l => <tr key={l.id}><td>{fd(l.fecha)}</td><td>{l.nombre}</td><td>{l.accion}</td></tr>)
              : <tr><td colSpan={3}>Aún no hay registros</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
