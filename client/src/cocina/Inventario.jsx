import { useState } from 'react';
import { api } from '../api.js';
import { useCarga } from './hooks.js';
import { fd, fmtStock, money, nivel, stockBajo, textoEliminar } from './util.js';
import { CATEGORIAS, deCategoria, filtrarCompras, nombreSurtidor, nombreTipo, surtidorCompra, totalInvertido, ultimaCompra, validarCompra } from './inventario.js';
import { aviso, exito, toastError } from './toast.js';
import SelectUnidad from './SelectUnidad.jsx';
import MedidasPropias from './MedidasPropias.jsx';
import TiposBebida from './TiposBebida.jsx';

const VACIO = { nombre: '', tipo: 'insumo', cantidad: '', unidad: 'und', costo: '', surtidor: 'tienda', tipoBebidaId: '', tamano: '' };

/**
 * Historial de compras con buscador (hc original). Se reutiliza en Reporte.
 * Con `onAnular` cada compra trae el botón "Eliminar".
 */
export function HistorialCompras({ compras, onAnular }) {
  const [q, setQ] = useState('');
  const l = filtrarCompras(compras, q);
  return (
    <>
      <input placeholder="🔎 Buscar compra" value={q} onChange={e => setQ(e.target.value)} style={{ margin: '.6rem 0' }} />
      <table>
        <tbody>
          <tr><th>Fecha y hora</th><th>Insumo</th><th>Cantidad</th><th>Costo</th><th>Surtidor</th><th>Registró</th>{onAnular && <th />}</tr>
          {l.length ? l.map(c => (
            <tr key={c.id}><td>{fd(c.fecha)}</td><td>{c.insumo?.nombre}</td><td>{c.cantidad} {c.unidad}</td><td>{money(c.costo)}</td>
              <td>{surtidorCompra(c)}</td><td>{c.registradoPor?.nombre || ''}</td>
              {onAnular && <td><button className="btn s" onClick={() => onAnular(c)}>Eliminar</button></td>}</tr>
          )) : <tr><td colSpan={onAnular ? 7 : 6}>Sin compras registradas</td></tr>}
        </tbody>
      </table>
    </>
  );
}

/** Tabla de insumos o salsas (it original). */
function TablaInsumos({ lista, compras, surtidores, tipos, bebida, onCantidad, onBorrar }) {
  return (
    <table>
      <tbody>
        <tr><th>Producto</th>{bebida && <><th>Tipo</th><th>Tamaño</th></>}<th>Ingresó</th><th>Cantidad</th><th>Surtidor</th><th>Costo</th><th>Invertido</th><th>Registró</th><th>Nivel</th><th></th></tr>
        {lista.length ? lista.map(x => {
          const u = ultimaCompra(compras, x.id), r = nivel(x);
          return (
            <tr key={x.id}>
              <td><b>{x.nombre}</b></td>
              {bebida && <><td>{nombreTipo(x, tipos)}</td><td>{x.tamano || '—'}</td></>}
              <td>{u ? fd(u.fecha) : '—'}</td>
              <td>
                <input key={x.stock} type="number" step="any" min="0" defaultValue={fmtStock(x.stock)} style={{ width: '6.5rem' }}
                  aria-label={`Cantidad de ${x.nombre}`} onBlur={e => onCantidad(x, e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} /> {x.unidad}{stockBajo(x) ? ' ⚠️' : ''}
              </td>
              <td>{nombreSurtidor(x.surtidorId, surtidores)}</td>
              <td>{x.costo ? money(x.costo) : '—'}</td>
              <td>{x.invertido != null ? money(x.invertido) : '—'}</td>
              <td>{u?.registradoPor?.nombre || '—'}</td>
              <td style={{ minWidth: 80 }}><div className="bar"><i style={{ width: `${Math.min(100, r * 100)}%` }} /></div></td>
              <td><button className="btn s" aria-label="Eliminar" onClick={() => onBorrar(x)}>✕</button></td>
            </tr>
          );
        }) : <tr><td colSpan={bebida ? 11 : 9}>Sin productos</td></tr>}
      </tbody>
    </table>
  );
}

/** Resumen del costo invertido (suma de compras) por categoría y en total, calculado en el servidor. */
function ResumenInvertido({ totales }) {
  const filas = [['Insumos', totales.insumos], ['Salsas', totales.salsas], ['Bebidas', totales.bebidas], ['Total general', totales.total]];
  return (
    <section aria-label="Costo invertido" style={{ marginBottom: '1rem' }}>
      <h3>Costo invertido</h3>
      <div className="kpis">
        {filas.map(([t, v]) => (
          <div key={t} className="card kpi" data-total={t === 'Total general' ? 'general' : undefined}><small>{t}</small><b>{money(v)}</b></div>
        ))}
      </div>
    </section>
  );
}

/** Pestaña Inventario: insumos, salsas, ingreso de compras e historial. */
export default function Inventario() {
  const ins = useCarga('/api/insumos', /** @type {any[]} */ ([]));
  const com = useCarga('/api/compras', /** @type {any[]} */ ([]));
  const sur = useCarga('/api/surtidores', /** @type {any[]} */ ([]));
  const tot = useCarga('/api/inventario/totales', /** @type {any} */ (null));
  const tip = useCarga('/api/tipos-bebida', /** @type {any[]} */ ([]));
  const [cat, setCat] = useState('todas');
  const [enUso, setEnUso] = useState(/** @type {null|{x:any, detalles:any[]}} */ (null));
  const [f, setF] = useState(VACIO);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const beb = f.tipo === 'bebida';
  const existente = ins.data.find(x => x.nombre.trim().toLowerCase() === f.nombre.trim().toLowerCase());

  async function onCantidad(x, v) {
    if (v === '' || !(+v >= 0) || +v === fmtStock(x.stock)) return;
    const { id, ...resto } = x;
    try {
      await api.put(`/api/insumos/${id}`, { ...resto, stock: +v, stockReferencia: Math.max(+x.stockReferencia || 0, +v) });
    } catch (e) { toastError(e); }
    ins.recargar();
  }

  const recargarTodo = () => { ins.recargar(); com.recargar(); tot.recargar(); };

  async function onBorrar(x) {
    if (!confirm(textoEliminar(`"${x.nombre}" del inventario`))) return;
    try { await api.del(`/api/insumos/${x.id}`); setEnUso(null); exito('Insumo eliminado'); } catch (e) {
      if (e?.status === 409 && e.data?.code === 'EN_USO') setEnUso({ x, detalles: e.data.detalles ?? [] });
      else toastError(e);
    }
    recargarTodo();
  }

  async function forzar() {
    if (!enUso) return;
    const { x, detalles } = enUso;
    const platos = [...new Set(detalles.map(d => d.plato))].join(', ');
    if (!confirm(`Se quitará "${x.nombre}" de las recetas de: ${platos}. Esos platos dejarán de descontarlo del inventario y el insumo se borrará definitivamente, con sus compras. ¿Continuar?`)) return;
    try { await api.del(`/api/insumos/${x.id}?forzar=1`); setEnUso(null); exito('Insumo eliminado'); } catch (e) { toastError(e); }
    recargarTodo();
  }

  async function anular(c) {
    if (!confirm(`¿Eliminar esta compra de ${c.insumo?.nombre ?? 'producto'}?

Se resta del stock y se borra definitivamente.`)) return;
    try { await api.del(`/api/compras/${c.id}`); exito('Compra eliminada'); } catch (e) { toastError(e); }
    recargarTodo();
  }

  async function compra() {
    const r = validarCompra(f, ins.data);
    if ('error' in r) return aviso(r.error);
    try {
      await api.post('/api/compras', r.body);
      setF(VACIO);
      exito(r.nuevo ? 'Producto creado y guardado' : 'Ingreso guardado');
    } catch (e) { toastError(e); }
    recargarTodo();
  }

  const props = { compras: com.data, surtidores: sur.data, tipos: tip.data, onCantidad, onBorrar };
  return (
    <>
      <h2>Inventario</h2>
      <p className="sm" style={{ margin: '.5rem 0 1rem' }}>La cantidad baja sola con cada plato que preparas, en la misma unidad del inventario.{!tot.data && <> Invertido en total: <b>{money(totalInvertido(com.data))}</b></>}</p>
      {tot.data && <ResumenInvertido totales={tot.data} />}
      <div className="card" style={{ marginBottom: '1rem' }}>
        <h3>Ingresar producto</h3>
        <p className="sm">Si el producto no existe, se crea al guardar.</p>
        <div className="fg">
          <input list="ls" placeholder="Producto (nuevo o existente)" value={f.nombre} onChange={set('nombre')} />
          <datalist id="ls">{ins.data.map(x => <option key={x.id}>{x.nombre}</option>)}</datalist>
          <select aria-label="Categoría" value={f.tipo} onChange={set('tipo')}>
            {CATEGORIAS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
          {beb && !existente && (
            <>
              <select aria-label="Tipo de bebida" value={f.tipoBebidaId} onChange={set('tipoBebidaId')}>
                <option value="">Tipo de bebida…</option>
                {tip.data.map(t => <option key={t.id} value={String(t.id)}>{t.nombre}</option>)}
              </select>
              <input placeholder="Tamaño (ej: 237 ml)" aria-label="Tamaño" value={f.tamano} onChange={set('tamano')} />
            </>
          )}
          <input type="number" step={beb ? 1 : 'any'} min="0" placeholder={beb ? 'Cantidad (und)' : 'Cantidad'} aria-label="Cantidad" value={f.cantidad} onChange={set('cantidad')} />
          {!beb && <SelectUnidad value={f.unidad} onChange={set('unidad')} />}
          <input type="number" placeholder={beb ? 'Costo de compra total COP' : 'Costo total COP'} aria-label="Costo total COP" value={f.costo} onChange={set('costo')} />
          <select aria-label="Surtidor" value={f.surtidor} onChange={set('surtidor')}>
            <option value="tienda">🏪 Compra en tienda</option>
            {sur.data.map(z => <option key={z.id} value={String(z.id)}>🚚 {z.nombre}</option>)}
          </select>
          <button className="btn" onClick={compra}>Guardar en inventario</button>
        </div>
      </div>
      {enUso && (
        <div className="card" role="alert" style={{ marginBottom: '1rem' }}>
          <p><b>No se puede eliminar "{enUso.x.nombre}" todavía.</b></p>
          <p>Lo usan: {[...new Set(enUso.detalles.map(d => d.plato))].join(', ')}</p>
          <button className="btn s y" onClick={forzar}>Quitarlo de esos platos y eliminar</button>{' '}
          <button className="btn s" onClick={() => setEnUso(null)}>Cancelar</button>
        </div>
      )}
      <div className="row" style={{ marginBottom: '1rem', alignItems: 'center' }}>
        <label style={{ margin: 0 }}>Ver categoría
          <select aria-label="Filtrar por categoría" value={cat} onChange={e => setCat(e.target.value)}>
            <option value="todas">Todas</option>
            {CATEGORIAS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
        </label>
      </div>
      {CATEGORIAS.filter(([k]) => cat === 'todas' || cat === k).map(([k, t]) => (
        <div key={k} className="card scr" style={{ marginBottom: '1rem' }}>
          <h3>{t}</h3><TablaInsumos lista={deCategoria(ins.data, k)} bebida={k === 'bebida'} {...props} />
        </div>
      ))}
      <TiposBebida tipos={tip.data} recargar={() => { tip.recargar(); ins.recargar(); }} />
      <MedidasPropias />
      <div className="card scr">
        <h3>Historial de compras</h3>
        <HistorialCompras compras={com.data} onAnular={anular} />
      </div>
    </>
  );
}

