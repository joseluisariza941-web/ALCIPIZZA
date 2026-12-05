// @ts-check
// Ola 4 v5 · Pago mixto de la mesera, reinicios con BORRAR, eliminar clientes y sin "ver eliminados/archivados".
import { expect, test } from '@playwright/test';
import { entrar, USUARIOS } from './ayuda.js';
import {
  ajustar, apiCliente, apiCocina, celularUnico, clienteApi, crearPlato, iniciarSesion, pedidoWebApi, quitarPlato, sesionCocina,
  tarjetaCocina, unico,
} from './ayuda-v3.js';

test.describe.configure({ mode: 'serial' });

const BASE = () => /** @type {string} */ (test.info().project.use.baseURL);

/** Lleva un pedido de nuevo a entregado y lo cobra en efectivo (cocina, por API). @param {ReturnType<typeof clienteApi>} api @param {number} id @param {number} total */
async function cobrarEnEfectivo(api, id, total) {
  for (const estado of ['preparando', 'listo', 'entregado']) expect((await api.patch(`/api/pedidos/${id}/estado`, { estado })).ok).toBe(true);
  const r = await api.post(`/api/pedidos/${id}/pago`, { pagos: [{ metodo: 'ef', monto: total }] });
  expect(r.ok, JSON.stringify(r.datos)).toBe(true);
}

/** Deja todos los pedidos cerrados (lo que otras pruebas dejaron en curso), para medir el reinicio sin ruido. @param {ReturnType<typeof clienteApi>} api */
async function cerrarTodo(api) {
  const lista = (await api.get('/api/pedidos?desde=2000-01-01T00:00:00Z')).datos;
  for (const p of lista) {
    if (p.estado === 'nuevo' || p.estado === 'preparando') await api.patch(`/api/pedidos/${p.id}/estado`, { estado: 'cancelado' });
    else if (p.estado === 'listo') await api.patch(`/api/pedidos/${p.id}/estado`, { estado: 'entregado' });
    if (p.estado !== 'cancelado' && p.estado !== 'nuevo' && p.estado !== 'preparando' && p.pagoEstado !== 'pagado') {
      await api.post(`/api/pedidos/${p.id}/pago`, { pagos: [{ metodo: 'ef', monto: p.total }] });
    }
  }
}

/** Ventas por método de pago: { Nequi: 30000, ... } desde la API. @param {ReturnType<typeof clienteApi>} api */
async function porMetodo(api) {
  const d = (await api.get('/api/reportes/ventas?desde=2000-01-01&hasta=2100-01-01')).datos;
  return Object.fromEntries(d.porMetodo.map(/** @param {any} m */ m => [m.metodo, Number(m.total)]));
}

test('pago mixto: la mesera cobra $47.000 con Nequi 30.000 + Efectivo 17.000; confirmar espera a que cuadre y el reporte suma ambos', async ({ page, playwright }) => {
  test.setTimeout(150_000);
  const s = unico();
  const cocina = await apiCocina(playwright, BASE());
  const ana = clienteApi(await playwright.request.newContext({ baseURL: BASE() }));
  await iniciarSesion(ana, USUARIOS.ana);
  const plato = await crearPlato(cocina, `Plato Mixto ${s}`, 47000);
  const antes = await porMetodo(cocina);

  const r = await ana.post('/api/pedidos', { destino: 'Mesa 1', items: [{ platoId: plato.id, varianteId: plato.varianteId, extras: [], salsas: [], sin: [], nota: '' }] });
  expect(r.status, JSON.stringify(r.datos)).toBe(201);
  const id = r.datos.pedido.id;
  expect(r.datos.pedido.total).toBe(47000);
  await cocina.patch(`/api/pedidos/${id}/estado`, { estado: 'preparando' });
  await cocina.patch(`/api/pedidos/${id}/estado`, { estado: 'listo' });

  await entrar(page, USUARIOS.ana);
  await page.getByRole('button', { name: /^Historial/ }).click();
  const tarjeta = page.locator('.card', { has: page.getByRole('heading', { name: `#${id}`, exact: true }) });
  await tarjeta.getByRole('button', { name: 'Confirmar pago' }).click();
  const cobro = page.getByRole('dialog', { name: `Cobrar pedido #${id}` }).or(page.locator('[aria-label="Cobrar pedido #' + id + '"]'));
  await expect(cobro).toContainText('$47.000');
  await cobro.getByRole('button', { name: 'Pago mixto (varios métodos)' }).click();
  await cobro.getByRole('button', { name: 'Nequi', exact: true }).click();
  await cobro.getByRole('button', { name: 'Efectivo', exact: true }).click();
  const confirmar = cobro.getByRole('button', { name: 'Confirmar pago' });
  await expect(confirmar).toBeDisabled(); // sin montos no cuadra
  await cobro.getByLabel('Monto Nequi').fill('30000');
  await cobro.getByLabel('Monto Efectivo').fill('10000');
  await expect(cobro.getByRole('status')).toContainText('Faltan $7.000');
  await expect(confirmar).toBeDisabled();
  await cobro.getByLabel('Monto Efectivo').fill('20000');
  await expect(cobro.getByRole('status')).toContainText('Sobran $3.000');
  await expect(confirmar).toBeDisabled();
  await cobro.getByLabel('Monto Efectivo').fill('17000');
  await expect(cobro.getByRole('status')).toContainText('Cuadra: $47.000');
  await expect(confirmar).toBeEnabled();
  await confirmar.click();
  await expect(tarjeta).toContainText('Pagado');

  // El recibo (tirilla) dice con qué se pagó
  await tarjeta.getByRole('button', { name: 'Tirilla' }).click();
  await expect(page.getByRole('dialog', { name: `Tirilla del pedido #${id}` })).toContainText('Pagado con Nequi $30.000 + Efectivo $17.000');
  await page.getByRole('dialog', { name: `Tirilla del pedido #${id}` }).getByRole('button', { name: 'Cerrar' }).click();

  // El reporte por método refleja ambos
  const despues = await porMetodo(cocina);
  expect((despues.Nequi || 0) - (antes.Nequi || 0)).toBe(30000);
  expect((despues.Efectivo || 0) - (antes.Efectivo || 0)).toBe(17000);
  await sesionCocina(page);
  await page.goto('/cocina/reporte');
  const tabla = page.locator('.card', { has: page.getByRole('heading', { name: 'Ventas por método de pago' }) });
  await expect(tabla.locator('tr', { hasText: 'Nequi' })).toContainText(`$${despues.Nequi.toLocaleString('es-CO')}`);
  await expect(tabla.locator('tr', { hasText: 'Efectivo' })).toContainText(`$${despues.Efectivo.toLocaleString('es-CO')}`);

  await cocina.patch(`/api/pedidos/${id}/estado`, { estado: 'entregado' }); // lo deja cerrado
  await quitarPlato(cocina, plato.id);
  await cocina.ctx.dispose();
});

test('reiniciar reportes (BORRAR): deja en cero lo cerrado y no borra un pedido en curso', async ({ page, playwright }) => {
  test.setTimeout(150_000);
  const s = unico();
  const cocina = await apiCocina(playwright, BASE());
  const cliente = await apiCliente(playwright, BASE());
  await cerrarTodo(cocina);
  const plato = await crearPlato(cocina, `Plato Reinicio ${s}`, 8000);
  const cobrado = await pedidoWebApi(cliente, plato, { cliente: `Cobrado ${s}` });
  await cobrarEnEfectivo(cocina, cobrado.id, 8000);
  const plato2 = await crearPlato(cocina, `Plato En Curso ${s}`, 5500);
  const enCurso = await pedidoWebApi(cliente, plato2, { cliente: `EnCurso ${s}` });

  await sesionCocina(page);
  await page.goto('/cocina/reporte');
  await expect(page.locator('.kpi', { hasText: 'Cobrado' })).not.toContainText('$0');
  await page.getByRole('button', { name: 'Reiniciar reportes' }).click();
  const dlg = page.getByRole('dialog', { name: 'Reiniciar reportes' });
  const borrar = dlg.getByRole('button', { name: 'Reiniciar reportes' });
  await expect(borrar).toBeDisabled();
  await dlg.getByLabel('Escribe BORRAR para confirmar').fill('borrar');
  await expect(borrar).toBeDisabled(); // exige mayúsculas
  await dlg.getByLabel('Escribe BORRAR para confirmar').fill('BORRAR');
  await borrar.click();
  await expect(dlg).toContainText('Reportes reiniciados');
  await dlg.getByRole('button', { name: 'Cerrar' }).click();

  // KPI en cero (lo cerrado y las compras); el pedido en curso sigue y es lo único que se cuenta
  await expect(page.locator('.kpi', { hasText: 'Invertido' })).toContainText('$0');
  await expect(page.locator('.kpi', { hasText: 'Cobrado' })).toContainText('$0');
  // Lo único que queda en los reportes es el pedido en curso ($5.500, con el método que eligió el cliente)
  await expect(page.locator('.kpi', { hasText: 'Vendido' })).toContainText('$5.500');
  await expect(page.locator('.kpi', { hasText: 'Pedidos' }).first()).toContainText('1');
  const metodos = page.locator('.card', { has: page.getByRole('heading', { name: 'Ventas por método de pago' }) });
  await expect(metodos.locator('tbody tr')).toHaveCount(1);
  await expect(metodos).toContainText('$5.500');
  const lista = (await cocina.get('/api/pedidos?desde=2000-01-01T00:00:00Z')).datos.map(/** @param {any} p */ p => p.id);
  expect(lista).toContain(enCurso.id);
  expect(lista).not.toContain(cobrado.id);
  await page.goto('/cocina');
  await expect(tarjetaCocina(page, enCurso.id)).toBeVisible();

  await cocina.patch(`/api/pedidos/${enCurso.id}/estado`, { estado: 'cancelado' });
  await quitarPlato(cocina, plato.id);
  await quitarPlato(cocina, plato2.id);
  await cocina.ctx.dispose();
});

test('Reiniciar Promociones y Reiniciar Puntos de Fidelidad piden BORRAR; los clientes se conservan con 0 puntos', async ({ page, playwright }) => {
  test.setTimeout(150_000);
  const s = unico();
  const cocina = await apiCocina(playwright, BASE());
  const cliente = await apiCliente(playwright, BASE());
  await ajustar(cocina, { puntosActivos: true, puntosPorMil: 10, puntosCanje: 100, descuentoCanje: 1000 });
  const plato = await crearPlato(cocina, `Plato Puntos ${s}`, 20000);
  const celular = celularUnico();
  const p = await pedidoWebApi(cliente, plato, { cliente: `Puntos ${s}`, celular });
  await cobrarEnEfectivo(cocina, p.id, 20000);

  await sesionCocina(page);
  await page.goto('/cocina/promociones');

  // Promociones
  await page.getByRole('button', { name: 'Estadísticas', exact: true }).click();
  await page.getByRole('button', { name: 'Reiniciar Promociones' }).click();
  let dlg = page.getByRole('dialog', { name: 'Reiniciar Promociones' });
  const boton = dlg.getByRole('button', { name: 'Reiniciar Promociones' });
  await expect(boton).toBeDisabled();
  await dlg.getByLabel('Escribe BORRAR para confirmar').fill('BORRAR');
  await boton.click();
  await expect(page.getByText('Estadísticas de promociones reiniciadas')).toBeVisible();
  await expect(page.locator('.kpi', { hasText: 'Pedidos con promoción' })).toContainText('0');
  await expect(page.locator('.kpi', { hasText: 'Combos vendidos' })).toContainText('0');

  // Puntos: el cliente tiene 200 y queda en 0, sin borrarse
  await page.getByRole('button', { name: 'Puntos de Fidelidad', exact: true }).click();
  const fila = page.getByRole('row').filter({ hasText: celular }).filter({ hasText: 'pts' });
  await expect(fila.locator('td').nth(2)).toHaveText('200 pts');
  await page.getByRole('button', { name: 'Reiniciar Puntos de Fidelidad' }).first().click();
  dlg = page.getByRole('dialog', { name: 'Reiniciar Puntos de Fidelidad' });
  await expect(dlg).toContainText('0 puntos');
  const b2 = dlg.getByRole('button', { name: 'Reiniciar Puntos de Fidelidad' });
  await expect(b2).toBeDisabled();
  await dlg.getByLabel('Escribe BORRAR para confirmar').fill('BORRAR');
  await b2.click();
  await expect(page.getByText('Puntos de fidelidad reiniciados')).toBeVisible();
  await expect(page.locator('.kpi', { hasText: 'Puntos en circulación' })).toContainText('0');
  await expect(fila.locator('td').nth(2)).toHaveText('0 pts'); // el cliente se conserva, con 0 puntos

  await ajustar(cocina, { puntosActivos: false, puntosPorMil: 1, puntosCanje: 100, descuentoCanje: 1000 });
  await quitarPlato(cocina, plato.id);
  await cocina.ctx.dispose();
});

test('eliminar un cliente lo quita de la lista', async ({ page, playwright }) => {
  test.setTimeout(120_000);
  const s = unico();
  const cocina = await apiCocina(playwright, BASE());
  const cliente = await apiCliente(playwright, BASE());
  await ajustar(cocina, { puntosActivos: true, puntosPorMil: 10, puntosCanje: 100, descuentoCanje: 1000 });
  const plato = await crearPlato(cocina, `Plato Cliente ${s}`, 15000);
  const celular = celularUnico();
  const p = await pedidoWebApi(cliente, plato, { cliente: `Borrame ${s}`, celular });
  await cobrarEnEfectivo(cocina, p.id, 15000);

  await sesionCocina(page);
  await page.goto('/cocina/clientes');
  const fila = page.locator('tr', { hasText: celular });
  await expect(fila).toBeVisible();
  page.once('dialog', d => d.accept());
  await fila.getByRole('button', { name: /^Eliminar/ }).click();
  await expect(page.getByText('Cliente eliminado')).toBeVisible();
  await expect(page.locator('tr', { hasText: celular })).toHaveCount(0);
  await page.reload();
  await expect(page.locator('tr', { hasText: celular })).toHaveCount(0);

  await ajustar(cocina, { puntosActivos: false, puntosPorMil: 1, puntosCanje: 100, descuentoCanje: 1000 });
  await quitarPlato(cocina, plato.id);
  await cocina.ctx.dispose();
});

test('ninguna pantalla ofrece "ver eliminados" ni "ver archivados"', async ({ page }) => {
  test.setTimeout(150_000);
  await sesionCocina(page);
  const rutas = ['/cocina', '/cocina/inventario', '/cocina/surtidores', '/cocina/comidas', '/cocina/promociones', '/cocina/clientes', '/cocina/reporte', '/cocina/personal', '/cocina/ajustes'];
  for (const r of rutas) {
    await page.goto(r);
    await expect(page.getByRole('button', { name: 'Salir' })).toBeVisible();
    await expect(page.getByText(/ver (los )?(eliminad|archivad)|mostrar (eliminad|archivad)/i), r).toHaveCount(0);
    await expect(page.getByRole('checkbox', { name: /eliminad|archivad/i }), r).toHaveCount(0);
    await expect(page.getByRole('button', { name: /eliminados|archivados|restaurar/i }), r).toHaveCount(0);
  }
  await page.goto('/cocina/reporte');
  await page.getByRole('button', { name: 'Facturas', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Facturas' })).toBeVisible();
  await expect(page.getByText(/eliminad|archivad/i)).toHaveCount(0);
});
