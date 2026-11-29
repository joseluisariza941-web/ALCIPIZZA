import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Comidas from './Comidas.jsx';
import Inventario from './Inventario.jsx';
import { reiniciarUnidades } from './unidades.js';
import { mockApi, renderWith } from '../test/helpers.jsx';
import { compras, extras, insumos, platos, surtidores } from './fixtures.js';

const BASICAS = [
  ['und', 'und'], ['g', 'g'], ['kg', 'kg'], ['lb', 'lb'], ['L', 'Litros'], ['ml', 'ml'],
].map(([codigo, nombre]) => ({ id: null, base: true, codigo, nombre, familia: 'x', factor: 1 }));
const SALCHICHA = { id: 5, nombre: 'Salchicha', tipo: 'insumo', unidad: 'und', stock: 10, stockReferencia: 20, costo: 0, surtidorId: null };
const CUCHARADA ={ id: 7, codigo: 'cda', nombre: 'Cucharada', familia: 'volumen', factor: 15, base: false };

const llamada = (f, metodo, url) => f.mock.calls.find(([u, o]) => u === url && (o?.method || 'GET') === metodo);
const cuerpo = (f, metodo, url) => JSON.parse(llamada(f, metodo, url)[1].body);

beforeEach(() => { reiniciarUnidades(); vi.stubGlobal('confirm', vi.fn(() => true)); });
afterEach(() => { reiniciarUnidades(); document.querySelectorAll('.toast:not([role])').forEach(e => e.remove()); });

const inv = {
  'GET /api/auth/csrf': { csrfToken: 't' }, 'GET /api/insumos': insumos, 'GET /api/compras': compras, 'GET /api/surtidores': surtidores,
};

describe('Agregar medida…', () => {
  it('crea una medida propia desde la lista de unidades y la deja elegida', async () => {
    const f = mockApi({
      ...inv, 'GET /api/unidades': BASICAS,
      'POST /api/unidades': b => ({ status: 201, body: { id: 7, base: false, ...b } }),
    });
    renderWith(<Inventario />);
    await screen.findByText('Queso', { selector: 'b' });
    const sel = screen.getByLabelText('Unidad');
    await userEvent.selectOptions(sel, 'Agregar medida…');
    const md = within(await screen.findByRole('dialog', { name: 'Agregar medida' }));
    await userEvent.type(md.getByLabelText('Nombre'), 'Cucharada');
    await userEvent.type(md.getByLabelText('Abreviatura'), 'cda');
    await userEvent.selectOptions(md.getByLabelText('Familia'), 'volumen');
    const factor = md.getByLabelText(/Equivale a cuántos/);
    await userEvent.clear(factor);
    await userEvent.type(factor, '15');
    await userEvent.click(md.getByRole('button', { name: 'Guardar medida' }));
    await vi.waitFor(() => expect(llamada(f, 'POST', '/api/unidades')).toBeTruthy());
    expect(cuerpo(f, 'POST', '/api/unidades')).toEqual({ codigo: 'cda', nombre: 'Cucharada', familia: 'volumen', factor: 15 });
  });

  it('no envía nada si faltan datos', async () => {
    const f = mockApi({ ...inv, 'GET /api/unidades': BASICAS });
    renderWith(<Inventario />);
    await screen.findByText('Queso', { selector: 'b' });
    await userEvent.selectOptions(screen.getByLabelText('Unidad'), 'Agregar medida…');
    await userEvent.click(within(await screen.findByRole('dialog', { name: 'Agregar medida' })).getByRole('button', { name: 'Guardar medida' }));
    expect(llamada(f, 'POST', '/api/unidades')).toBeUndefined();
  });

  it('las medidas propias aparecen en las listas de unidades', async () => {
    mockApi({ ...inv, 'GET /api/unidades': [...BASICAS, CUCHARADA] });
    renderWith(<Inventario />);
    await screen.findByText('Queso', { selector: 'b' });
    await vi.waitFor(() => expect([...screen.getByLabelText('Unidad').options].map(o => o.textContent)).toContain('cda'));
  });

  it('archiva una medida propia (no la borra) desde Inventario', async () => {
    const f = mockApi({ ...inv, 'GET /api/unidades': [...BASICAS, CUCHARADA], 'DELETE /api/unidades/7': { ok: true } });
    renderWith(<Inventario />);
    await userEvent.click(await screen.findByRole('button', { name: 'Archivar Cucharada' }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('se puede restaurar'));
    await vi.waitFor(() => expect(llamada(f, 'DELETE', '/api/unidades/7')).toBeTruthy());
  });
});

const base = {
  'GET /api/auth/csrf': { csrfToken: 't' }, 'GET /api/admin/platos': platos, 'GET /api/admin/extras': extras, 'GET /api/insumos': insumos,
  'GET /api/unidades': BASICAS,
};

describe('Editar plato: ingredientes sin unidad propia', () => {
  it('guarda sin cambiar la unidad cuando el ingrediente viene en und (unidad nula)', async () => {
    const hot = { ...platos[0], id: 3, nombre: 'Perro', ingredientes: [{ insumoId: 5, nombre: 'Salchicha', cantidad: 2, unidad: null, unidadInsumo: 'und' }] };
    const f = mockApi({ ...base, 'GET /api/insumos': [...insumos, SALCHICHA], 'GET /api/admin/platos': [hot], 'PUT /api/admin/platos/3': b => ({ id: 3, ...b }) });
    renderWith(<Comidas />);
    const fila = (await screen.findByText('Perro', { selector: 'b' })).closest('tr');
    await userEvent.click(within(fila).getByRole('button', { name: 'Editar' }));
    await userEvent.click(within(screen.getByRole('heading', { name: 'Editar plato' }).closest('.card')).getByRole('button', { name: 'Guardar' }));
    const b = cuerpo(f, 'PUT', '/api/admin/platos/3');
    expect(b.ingredientes).toEqual([{ insumoId: 5, cantidad: 2, unidad: 'und' }]);
  });

  it('también con unidad nula y sin unidadInsumo (toma la del insumo)', async () => {
    const hot = { ...platos[0], id: 3, nombre: 'Perro', ingredientes: [{ insumoId: 5, nombre: 'Salchicha', cantidad: 2 }] };
    const f = mockApi({ ...base, 'GET /api/insumos': [...insumos, SALCHICHA], 'GET /api/admin/platos': [hot], 'PUT /api/admin/platos/3': b => ({ id: 3, ...b }) });
    renderWith(<Comidas />);
    const fila = (await screen.findByText('Perro', { selector: 'b' })).closest('tr');
    await userEvent.click(within(fila).getByRole('button', { name: 'Editar' }));
    await userEvent.click(within(screen.getByRole('heading', { name: 'Editar plato' }).closest('.card')).getByRole('button', { name: 'Guardar' }));
    expect(cuerpo(f, 'PUT', '/api/admin/platos/3').ingredientes).toEqual([{ insumoId: 5, cantidad: 2, unidad: 'und' }]);
  });
});

describe('Foto, GIF o video del plato', () => {
  async function subir(archivo) {
    const f = mockApi({ ...base, 'PUT /api/admin/platos/1': b => ({ id: 1, ...b }) });
    renderWith(<Comidas />);
    const fila = (await screen.findByText('Pizza', { selector: 'b' })).closest('tr');
    await userEvent.click(within(fila).getByRole('button', { name: 'Editar' }));
    fireEvent.change(screen.getByLabelText('Foto del plato o bebida'), { target: { files: [archivo] } });
    return f;
  }

  it('acepta un GIF y lo envía sin recomprimir', async () => {
    const f = await subir(new File([new Uint8Array([71, 73, 70, 56, 57, 97])], 'a.gif', { type: 'image/gif' }));
    await vi.waitFor(() => expect(document.querySelector('#pvw img')).toBeTruthy());
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(cuerpo(f, 'PUT', '/api/admin/platos/1').imagenUrl).toMatch(/^data:image\/gif;base64,/);
  });

  it('acepta un video mp4 corto y lo muestra como video', async () => {
    const f = await subir(new File([new Uint8Array(500)], 'a.mp4', { type: 'video/mp4' }));
    await vi.waitFor(() => expect(document.querySelector('#pvw video')).toBeTruthy());
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(cuerpo(f, 'PUT', '/api/admin/platos/1').imagenUrl).toMatch(/^data:video\/mp4;base64,/);
  });

  it('un archivo de más de 8 MB no se envía y avisa el máximo', async () => {
    const f = await subir(new File([new Uint8Array(8 * 1024 * 1024 + 10)], 'grande.mp4', { type: 'video/mp4' }));
    expect(await screen.findByText(/máximo es 8 MB/)).toBeInTheDocument();
    expect(llamada(f, 'PUT', '/api/admin/platos/1')).toBeUndefined();
  });
});
