import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Comidas from './Comidas.jsx';
import { useCarga } from './hooks.js';
import { mockApi, renderWith } from '../test/helpers.jsx';
import { extras, insumos, platos } from './fixtures.js';

const base = {
  'GET /api/auth/csrf': { csrfToken: 't' }, 'GET /api/admin/platos': platos, 'GET /api/admin/extras': extras, 'GET /api/insumos': insumos,
};
const llamada = (f, metodo, url) => f.mock.calls.find(([u, o]) => u === url && (o?.method || 'GET') === metodo);
const cuerpo = (f, metodo, url) => JSON.parse(llamada(f, metodo, url)[1].body);

beforeEach(() => { vi.stubGlobal('confirm', vi.fn(() => true)); });
afterEach(() => { document.querySelectorAll('.toast:not([role])').forEach(e => e.remove()); });

describe('useCarga con StrictMode', () => {
  it('guarda los datos aunque el efecto se monte dos veces', async () => {
    mockApi({ 'GET /api/admin/platos': [{ id: 1, nombre: 'Pizza' }] });
    function Datos() {
      const { data } = useCarga('/api/admin/platos', []);
      return <p>{data.length} platos cargados</p>;
    }
    renderWith(<StrictMode><Datos /></StrictMode>);
    expect(await screen.findByText('1 platos cargados')).toBeInTheDocument();
  });
});

describe('Comidas: platos y bebidas', () => {
  it('lista los platos con categoría, tamaños, ingredientes y salsas', async () => {
    mockApi(base);
    renderWith(<Comidas />);
    const fila = (await screen.findByText('Pizza', { selector: 'b' })).closest('tr');
    const t = within(fila);
    expect(t.getByText('Pizzas')).toHaveClass('bd');
    expect(t.getByText('Pequeña $16.000')).toHaveClass('pl');
    expect(t.getByText('Queso 100 g')).toHaveClass('pl', 'ig2');
    expect(t.getByText('🥫 Ketchup')).toHaveClass('pl');
    // Las bebidas (categoría Bebidas) salen de la pestaña Platos.
    expect(screen.queryByText('Gaseosa', { selector: 'b' })).toBeNull();
  });

  it('muestra un plato con variantes, ingredientes y salsas nulos', async () => {
    mockApi({ ...base, 'GET /api/admin/platos': [{ id: 99, nombre: 'Plato raro', categoria: 'Pizzas', variantes: null, ingredientes: null, salsas: null }] });
    renderWith(<Comidas />);
    expect(await screen.findByText('Plato raro', { selector: 'b' })).toBeInTheDocument();
  });

  it('elimina un plato tras confirmar', async () => {
    const f = mockApi({ ...base, 'DELETE /api/admin/platos/1': { ok: true } });
    renderWith(<Comidas />);
    const fila = (await screen.findByText('Pizza', { selector: 'b' })).closest('tr');
    await userEvent.click(within(fila).getByRole('button', { name: 'Eliminar' }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('no se puede deshacer'));
    expect(llamada(f, 'DELETE', '/api/admin/platos/1')).toBeTruthy();
  });

  it('crea un plato nuevo desde el formulario', async () => {
    const f = mockApi({ ...base, 'POST /api/admin/platos': b => ({ status: 201, body: { id: 9, ...b } }) });
    renderWith(<Comidas />);
    await userEvent.click(await screen.findByRole('button', { name: '+ Nuevo plato' }));
    const md = within(screen.getByRole('heading', { name: 'Nuevo plato' }).closest('.card'));
    await userEvent.type(md.getByLabelText('Nombre'), 'Hamburguesa');
    await userEvent.type(md.getByPlaceholderText('Categoría'), 'Hamburguesas');
    await userEvent.type(md.getByPlaceholderText('Tamaño (ej: Mediana)'), 'Sencilla');
    await userEvent.type(md.getByPlaceholderText('Precio'), '12000');
    await userEvent.type(md.getByPlaceholderText('Insumo'), 'Carne');
    await userEvent.type(md.getByPlaceholderText('Cantidad'), '0.15');
    await userEvent.selectOptions(md.getByLabelText('Unidad'), 'kg');
    await userEvent.click(md.getByRole('button', { name: 'Ketchup' }));
    await userEvent.click(md.getByRole('button', { name: 'Queso extra · +$2.000' }));
    await userEvent.click(md.getByRole('button', { name: 'Guardar' }));
    expect(cuerpo(f, 'POST', '/api/admin/platos')).toEqual({
      nombre: 'Hamburguesa', emoji: '🍽️', categoria: 'Hamburguesas', imagenUrl: '',
      variantes: [{ nombre: 'Sencilla', precio: 12000, multiplicador: 1 }],
      ingredientes: [{ insumoId: 2, cantidad: 0.15, unidad: 'kg' }], salsas: [3], extras: [4],
    });
    await vi.waitFor(() => expect(screen.queryByRole('heading', { name: 'Nuevo plato' })).toBeNull());
  });

  it('agrega y quita tamaños', async () => {
    mockApi(base);
    renderWith(<Comidas />);
    await userEvent.click(await screen.findByRole('button', { name: '+ Nuevo plato' }));
    const md = within(screen.getByRole('heading', { name: 'Nuevo plato' }).closest('.card'));
    await userEvent.click(md.getByRole('button', { name: '+ Tamaño' }));
    expect(md.getAllByPlaceholderText('Tamaño (ej: Mediana)')).toHaveLength(2);
    await userEvent.click(md.getAllByRole('button', { name: 'Quitar' })[0]);
    expect(md.getAllByPlaceholderText('Tamaño (ej: Mediana)')).toHaveLength(1);
  });

  it('muestra el error de validación y no envía', async () => {
    const f = mockApi(base);
    renderWith(<Comidas />);
    await userEvent.click(await screen.findByRole('button', { name: '+ Nuevo plato' }));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Completa nombre, categoría, al menos un tamaño con precio y un ingrediente')).toHaveClass('toast');
    expect(llamada(f, 'POST', '/api/admin/platos')).toBeFalsy();
  });

  it('las bebidas ya no se pueden elegir en un plato nuevo', async () => {
    const f = mockApi(base);
    renderWith(<Comidas />);
    await userEvent.click(await screen.findByRole('button', { name: '+ Nuevo plato' }));
    expect(document.querySelector('#cl').textContent).not.toMatch(/Bebidas/);
    const md = within(screen.getByRole('heading', { name: 'Nuevo plato' }).closest('.card'));
    await userEvent.type(md.getByLabelText('Nombre'), 'Agua');
    await userEvent.type(md.getByPlaceholderText('Categoría'), 'Bebidas');
    await userEvent.type(md.getByPlaceholderText('Insumo'), 'Gaseosa');
    await userEvent.type(md.getByPlaceholderText('Cantidad'), '1');
    await userEvent.type(md.getByPlaceholderText('Tamaño (ej: Mediana)'), '1 L');
    await userEvent.type(md.getByPlaceholderText('Precio'), '3000');
    await userEvent.click(md.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Las bebidas se crean en la pestaña Bebidas')).toBeInTheDocument();
    expect(llamada(f, 'POST', '/api/admin/platos')).toBeFalsy();
  });

  it('edita un plato existente con PUT', async () => {
    const f = mockApi({ ...base, 'GET /api/admin/platos': [{ ...platos[0], categoria: 'Hamburguesas' }], 'PUT /api/admin/platos/1': b => ({ id: 1, ...b }) });
    renderWith(<Comidas />);
    const fila = (await screen.findByText('Pizza', { selector: 'b' })).closest('tr');
    await userEvent.click(within(fila).getByRole('button', { name: 'Editar' }));
    const md = within(screen.getByRole('heading', { name: 'Editar plato' }).closest('.card'));
    expect(md.getByLabelText('Nombre')).toHaveValue('Pizza');
    const precio = md.getByPlaceholderText('Precio');
    await userEvent.clear(precio);
    await userEvent.type(precio, '17000');
    await userEvent.click(md.getByRole('button', { name: 'Guardar' }));
    expect(cuerpo(f, 'PUT', '/api/admin/platos/1')).toMatchObject({
      nombre: 'Pizza', variantes: [{ id: 1, nombre: 'Pequeña', precio: 17000, multiplicador: 1 }], salsas: [3], extras: [4],
    });
  });

  describe('pizzas', () => {
    const tamanos = [
      { id: 1, nombre: 'Personal', precio: 18000, multiplicador: 0.5, porciones: 4, orden: 1, activo: true },
      { id: 2, nombre: 'Mediana', precio: 30000, multiplicador: 1, porciones: 8, orden: 2, activo: true },
      { id: 3, nombre: 'Gigante', precio: 50000, multiplicador: 2, porciones: 12, orden: 3, activo: false },
    ];
    const pizzaBase = { ...base, 'GET /api/pizza-tamanos': tamanos };

    it('el formulario muestra los tamaños en solo lectura, sin salsas, y no envía variantes ni salsas', async () => {
      const f = mockApi({ ...pizzaBase, 'PUT /api/admin/platos/1': b => ({ id: 1, ...b }) });
      renderWith(<Comidas />);
      const fila = (await screen.findByText('Pizza', { selector: 'b' })).closest('tr');
      await userEvent.click(within(fila).getByRole('button', { name: 'Editar' }));
      const md = within(screen.getByRole('heading', { name: 'Editar plato' }).closest('.card'));
      await vi.waitFor(() => expect(md.getByText(/Personal \$18\.000 · 4 porciones · consumo ×0\.5/)).toBeInTheDocument());
      expect(md.getByText(/Mediana \$30\.000 · 8 porciones · consumo ×1/)).toBeInTheDocument();
      expect(md.queryByText(/Gigante/)).toBeNull();
      expect(md.getByText('El precio lo define el tamaño; se edita en 🍕 Tamaños de pizza')).toBeInTheDocument();
      expect(md.queryByPlaceholderText('Precio')).toBeNull();
      expect(md.queryByRole('button', { name: '+ Tamaño' })).toBeNull();
      expect(md.queryByText(/Salsas que lleva/)).toBeNull();
      expect(md.getByText(/¿Qué lleva\?/)).toBeInTheDocument();
      expect(md.getByRole('button', { name: '+ Ingrediente' })).toBeInTheDocument();
      expect(md.getByLabelText('Foto del plato o bebida')).toBeInTheDocument();
      await userEvent.click(md.getByRole('button', { name: 'Guardar' }));
      const b = cuerpo(f, 'PUT', '/api/admin/platos/1');
      expect(b).not.toHaveProperty('variantes');
      expect(b).not.toHaveProperty('salsas');
      expect(b).toMatchObject({ categoria: 'Pizzas', ingredientes: [{ insumoId: 1, cantidad: 100, unidad: 'g' }], extras: [4], activo: true });
    });

    it('una pizza inactiva se ve como Inactiva y se puede activar', async () => {
      const f = mockApi({ ...pizzaBase, 'GET /api/admin/platos': [{ ...platos[0], activo: false }], 'PUT /api/admin/platos/1': b => ({ id: 1, ...b }) });
      renderWith(<Comidas />);
      const fila = (await screen.findByText('Pizza', { selector: 'b' })).closest('tr');
      expect(within(fila).getByText('Inactiva')).toHaveClass('bd');
      await userEvent.click(within(fila).getByRole('button', { name: 'Activar Pizza' }));
      const b = cuerpo(f, 'PUT', '/api/admin/platos/1');
      expect(b.activo).toBe(true);
      expect(b).not.toHaveProperty('variantes');
    });

    it('un plato activo no ofrece el botón Activar', async () => {
      mockApi(pizzaBase);
      renderWith(<Comidas />);
      await screen.findByText('Pizza', { selector: 'b' });
      expect(screen.queryByRole('button', { name: /Activar/ })).toBeNull();
    });

    it('🍕 Tamaños de pizza: lista, crea, edita y borra', async () => {
      const f = mockApi({ ...pizzaBase,
        'POST /api/pizza-tamanos': b => ({ status: 201, body: { id: 9, ...b } }),
        'PUT /api/pizza-tamanos/1': b => ({ id: 1, ...b }),
        'DELETE /api/pizza-tamanos/3': { ok: true } });
      renderWith(<Comidas />);
      await userEvent.click(await screen.findByRole('button', { name: '🍕 Tamaños de pizza' }));
      const d = within(await screen.findByRole('dialog', { name: 'Tamaños de pizza' }));
      expect(await d.findByLabelText('Precio de Personal')).toHaveValue(18000);
      expect(d.getByLabelText('Porciones de Mediana')).toHaveValue(8);
      expect(d.getByLabelText('Consumo de Personal')).toHaveValue(0.5);
      expect(d.getByLabelText('Activo Gigante')).not.toBeChecked();

      await userEvent.clear(d.getByLabelText('Precio de Personal'));
      await userEvent.type(d.getByLabelText('Precio de Personal'), '19000');
      await userEvent.click(d.getByRole('button', { name: 'Guardar Personal' }));
      expect(cuerpo(f, 'PUT', '/api/pizza-tamanos/1')).toEqual({ nombre: 'Personal', precio: 19000, multiplicador: 0.5, porciones: 4, orden: 1, activo: true });

      await userEvent.type(d.getByLabelText('Nombre nuevo'), 'Familiar');
      await userEvent.type(d.getByLabelText('Precio nuevo'), '45000');
      await userEvent.type(d.getByLabelText('Porciones nuevo'), '10');
      await userEvent.clear(d.getByLabelText('Consumo nuevo'));
      await userEvent.type(d.getByLabelText('Consumo nuevo'), '1.5');
      await userEvent.click(d.getByRole('button', { name: '+ Agregar' }));
      expect(cuerpo(f, 'POST', '/api/pizza-tamanos')).toEqual({ nombre: 'Familiar', precio: 45000, multiplicador: 1.5, porciones: 10, orden: 0, activo: true });

      await userEvent.click(d.getByRole('button', { name: 'Eliminar Gigante' }));
      expect(llamada(f, 'DELETE', '/api/pizza-tamanos/3')).toBeTruthy();
    });

    it('muestra el mensaje del 409 TAMANO_EN_USO al desactivar o borrar', async () => {
      const msg = 'No se puede: Pizza Hawaiana se quedaría sin tamaños';
      mockApi({ ...pizzaBase,
        'PUT /api/pizza-tamanos/2': { status: 409, body: { error: msg, code: 'TAMANO_EN_USO' } },
        'DELETE /api/pizza-tamanos/1': { status: 409, body: { error: msg, code: 'TAMANO_EN_USO' } } });
      renderWith(<Comidas />);
      await userEvent.click(await screen.findByRole('button', { name: '🍕 Tamaños de pizza' }));
      const d = within(await screen.findByRole('dialog', { name: 'Tamaños de pizza' }));
      await userEvent.click(await d.findByLabelText('Activo Mediana'));
      expect(await d.findByRole('alert')).toHaveTextContent(msg);
      await userEvent.click(d.getByRole('button', { name: 'Eliminar Personal' }));
      expect(d.getByRole('alert')).toHaveTextContent(msg);
    });

    it('valida el tamaño nuevo sin llamar a la API', async () => {
      const f = mockApi(pizzaBase);
      renderWith(<Comidas />);
      await userEvent.click(await screen.findByRole('button', { name: '🍕 Tamaños de pizza' }));
      const d = within(await screen.findByRole('dialog', { name: 'Tamaños de pizza' }));
      await userEvent.click(d.getByRole('button', { name: '+ Agregar' }));
      expect(await screen.findByText('Escribe el nombre del tamaño')).toBeInTheDocument();
      expect(llamada(f, 'POST', '/api/pizza-tamanos')).toBeFalsy();
    });

    it('+ Combinaciones: lista, crea con 1 a 4 sabores, edita y borra', async () => {
      const preps = [{ id: 1, nombre: 'Completa', sabores: 1, orden: 1, activo: true }, { id: 2, nombre: 'Mitad y mitad', sabores: 2, orden: 2, activo: false }];
      const f = mockApi({ ...pizzaBase, 'GET /api/pizza-preparaciones': preps,
        'POST /api/pizza-preparaciones': b => ({ status: 201, body: { id: 5, ...b } }),
        'PUT /api/pizza-preparaciones/2': b => ({ id: 2, ...b }),
        'DELETE /api/pizza-preparaciones/1': { ok: true } });
      renderWith(<Comidas />);
      await userEvent.click(await screen.findByRole('button', { name: '+ Combinaciones' }));
      const d = within(await screen.findByRole('dialog', { name: 'Combinaciones de pizza' }));
      expect(await d.findByLabelText('Sabores de Mitad y mitad')).toHaveValue('2');
      expect(d.getByLabelText('Activo Mitad y mitad')).not.toBeChecked();
      expect(within(d.getByLabelText('Sabores nuevo')).getAllByRole('option').map(o => o.textContent)).toEqual(['1', '2', '3', '4']);

      await userEvent.click(d.getByLabelText('Activo Mitad y mitad'));
      expect(cuerpo(f, 'PUT', '/api/pizza-preparaciones/2')).toEqual({ nombre: 'Mitad y mitad', sabores: 2, orden: 2, activo: true });

      await userEvent.type(d.getByLabelText('Nombre nuevo'), 'Tres sabores');
      await userEvent.selectOptions(d.getByLabelText('Sabores nuevo'), '3');
      await userEvent.click(d.getByRole('button', { name: '+ Agregar' }));
      expect(cuerpo(f, 'POST', '/api/pizza-preparaciones')).toEqual({ nombre: 'Tres sabores', sabores: 3, orden: 0, activo: true });

      await userEvent.click(d.getByRole('button', { name: 'Eliminar Completa' }));
      expect(llamada(f, 'DELETE', '/api/pizza-preparaciones/1')).toBeTruthy();
    });
  });

  it('sube la foto del plato como data URL', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const f = mockApi({ ...base, 'PUT /api/admin/platos/1': b => ({ id: 1, ...b }) });
    renderWith(<Comidas />);
    const fila = (await screen.findByText('Pizza', { selector: 'b' })).closest('tr');
    await userEvent.click(within(fila).getByRole('button', { name: 'Editar' }));
    const file = new File(['x'], 'foto.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('Foto del plato o bebida'), { target: { files: [file] } });
    await vi.waitFor(() => expect(document.querySelector('#pvw img')).toBeTruthy());
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(cuerpo(f, 'PUT', '/api/admin/platos/1').imagenUrl).toMatch(/^data:image\/png;base64,/);
  });
});

describe('Comidas: foto guardada con ruta corta', () => {
  it('muestra la vista previa como video y al guardar reenvía la misma ruta', async () => {
    const ruta = '/api/public/medios/plato/1?v=3';
    const f = mockApi({
      ...base, 'GET /api/admin/platos': platos.map(p => (p.id === 1 ? { ...p, imagenUrl: ruta, imagenTipo: 'video' } : p)),
      'PUT /api/admin/platos/1': b => ({ id: 1, ...b }),
    });
    renderWith(<Comidas />);
    const fila = (await screen.findByText('Pizza', { selector: 'b' })).closest('tr');
    await userEvent.click(within(fila).getByRole('button', { name: 'Editar' }));
    expect(document.querySelector('#pvw video')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(cuerpo(f, 'PUT', '/api/admin/platos/1').imagenUrl).toBe(ruta);
  });
});

describe('Comidas: extras', () => {
  const abrirExtras = async () => {
    renderWith(<Comidas />);
    await userEvent.click(await screen.findByRole('button', { name: 'Extras' }));
    return screen.findByRole('heading', { name: 'Extras' });
  };

  it('lista los extras con su insumo y edita el precio con PUT', async () => {
    const f = mockApi({ ...base, 'PUT /api/admin/extras/4': b => ({ id: 4, ...b }) });
    await abrirExtras();
    expect(await screen.findByDisplayValue('Queso extra')).toBeInTheDocument();
    expect(screen.getByLabelText('Insumo')).toHaveValue('Queso');
    const precio = screen.getByLabelText('Precio');
    await userEvent.clear(precio);
    await userEvent.type(precio, '2500');
    precio.blur();
    await vi.waitFor(() => expect(llamada(f, 'PUT', '/api/admin/extras/4')).toBeTruthy());
    expect(cuerpo(f, 'PUT', '/api/admin/extras/4')).toEqual({ nombre: 'Queso extra', insumoId: 1, cantidad: 30, unidad: 'g', precio: 2500, grupo: null });
    expect(await screen.findByText('Guardado')).toHaveClass('toast');
  });

  it('elimina un extra tras confirmar', async () => {
    const f = mockApi({ ...base, 'DELETE /api/admin/extras/4': { ok: true } });
    await abrirExtras();
    await userEvent.click(await screen.findByRole('button', { name: 'Eliminar' }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('no se puede deshacer'));
    expect(llamada(f, 'DELETE', '/api/admin/extras/4')).toBeTruthy();
  });

  it('quita el extra de un plato desde "Se ofrece en"', async () => {
    const f = mockApi({ ...base, 'PUT /api/admin/platos/1': b => ({ id: 1, ...b }) });
    await abrirExtras();
    const chip = await screen.findByRole('button', { name: '🍕 Pizza', pressed: true });
    await userEvent.click(chip);
    expect(cuerpo(f, 'PUT', '/api/admin/platos/1').extras).toEqual([]);
  });

  it('crea un extra y lo ofrece en los platos elegidos', async () => {
    const f = mockApi({ ...base, 'POST /api/admin/extras': b => ({ status: 201, body: { id: 7, ...b } }), 'PUT /api/admin/platos/2': b => ({ id: 2, ...b }) });
    await abrirExtras();
    const card = within(screen.getByRole('heading', { name: 'Nuevo extra' }).closest('.card'));
    await userEvent.click(card.getByRole('button', { name: '🥤 Gaseosa' }));
    await userEvent.type(card.getByPlaceholderText('Nombre (ej: Queso extra)'), 'Hielo');
    await userEvent.type(card.getByPlaceholderText('Insumo que descuenta'), 'Gaseosa');
    await userEvent.type(card.getByPlaceholderText('Cantidad'), '1');
    await userEvent.selectOptions(card.getByLabelText('Unidad'), 'und');
    await userEvent.type(card.getByPlaceholderText('Precio'), '500');
    await userEvent.click(card.getByRole('button', { name: 'Agregar extra' }));
    expect(cuerpo(f, 'POST', '/api/admin/extras')).toEqual({ nombre: 'Hielo', insumoId: 4, cantidad: 1, unidad: 'und', precio: 500, grupo: null });
    await vi.waitFor(() => expect(llamada(f, 'PUT', '/api/admin/platos/2')).toBeTruthy());
    expect(cuerpo(f, 'PUT', '/api/admin/platos/2').extras).toEqual([7]);
  });
});
