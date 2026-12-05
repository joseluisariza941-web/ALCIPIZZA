// @ts-check
// Ola 4 v5 · Bebidas (inventario -> ficha de venta -> pedido del cliente -> descuento), cantidad y orden de la portada.
import { expect, test } from '@playwright/test';
import { apiCocina, crearPlato, enviarPedidoCliente, quitarPlato, sesionCocina, tarjetaCocina, tarjetaPlato, unico } from './ayuda-v3.js';

test.describe.configure({ mode: 'serial' });

test('bebida: inventario, ficha de venta, el cliente pide 2 Quatro 350 ml y el inventario baja 2', async ({ page, playwright, baseURL }) => {
  test.setTimeout(150_000);
  const s = unico();
  const producto = `Quatro 350 ml ${s}`;
  const api = await apiCocina(playwright, /** @type {string} */ (baseURL));
  await sesionCocina(page);

  // 1. Inventario: producto de bebida, tipo Quatro, 350 ml, 10 und, costo
  await page.goto('/cocina/inventario');
  await page.getByPlaceholder('Producto (nuevo o existente)').fill(producto);
  await page.getByLabel('Categoría').first().selectOption({ label: 'Bebidas' });
  await page.getByLabel('Tipo de bebida').selectOption({ label: 'Quatro' });
  await page.getByLabel('Tamaño', { exact: true }).fill('350 ml');
  await page.getByLabel('Cantidad', { exact: true }).fill('10');
  await page.getByLabel('Costo total COP').fill('15000');
  await page.getByRole('button', { name: 'Guardar en inventario' }).click();
  await expect(page.getByText('Producto creado y guardado')).toBeVisible();
  const fila = page.locator('tr', { has: page.getByLabel(`Cantidad de ${producto}`) });
  await expect(fila).toContainText('Quatro');
  await expect(fila).toContainText('350 ml');
  await expect(fila.getByLabel(`Cantidad de ${producto}`)).toHaveValue('10');

  // 2. Comidas -> Bebidas: ficha de venta del tipo con precio
  await page.goto('/cocina/comidas');
  await page.getByRole('button', { name: 'Bebidas', exact: true }).click();
  await page.getByRole('button', { name: '+ Nueva bebida' }).click();
  const ficha = page.getByRole('dialog', { name: 'Nueva bebida' });
  await ficha.getByLabel('Tipo de bebida').selectOption({ label: 'Quatro' });
  await ficha.getByLabel(`Precio de venta de ${producto}`).fill('3500');
  await ficha.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('Bebida creada')).toBeVisible();
  await expect(page.locator('tr', { hasText: 'Quatro' })).toContainText('350 ml $3.500');

  // 3. El cliente toca Bebidas, ve los tipos, elige Quatro 350 ml x2 y pide
  const cliente = await page.context().browser().newContext({ reducedMotion: 'reduce' });
  const web = await cliente.newPage();
  await web.goto('/');
  await web.locator('.row').getByRole('button', { name: 'Bebidas', exact: true }).click();
  const tarjeta = web.locator('.tipo-bebida', { has: web.getByRole('heading', { name: 'Quatro', exact: true }) });
  await expect(tarjeta).toBeVisible();
  await expect(tarjeta).toContainText('desde $3.500');
  await tarjeta.getByRole('button', { name: 'Elegir tamaño' }).click();
  await web.getByRole('button', { name: /^350 ml · \$3\.500/ }).click();
  await web.getByRole('button', { name: 'Más' }).click();
  await expect(web.getByLabel('Cantidad elegida')).toHaveText('2');
  await web.getByRole('button', { name: 'Agregar', exact: true }).click();
  const ticket = web.locator('aside.tk');
  await expect(ticket).toContainText('2 × Quatro');
  await expect(ticket).toContainText('$7.000');
  const { id } = await enviarPedidoCliente(web, `Bebida ${s}`);
  await expect(web.getByText('2 × Quatro').first()).toBeVisible();
  await cliente.close();

  // 4. Cocina lo prepara y el inventario baja 2
  await page.goto('/cocina');
  const t = tarjetaCocina(page, id);
  await expect(t).toContainText('2× ');
  await t.getByRole('button', { name: /Preparar/ }).click();
  await expect(t.getByRole('button', { name: /Finalizar/ })).toBeVisible();
  await page.goto('/cocina/inventario');
  await expect(page.getByLabel(`Cantidad de ${producto}`)).toHaveValue('8');

  await api.patch(`/api/pedidos/${id}/estado`, { estado: 'cancelado' }); // repone el inventario
  await api.ctx.dispose();
});

test('cantidad en un plato y las categorías de la portada terminan en Bebidas', async ({ page, playwright, baseURL }) => {
  test.setTimeout(120_000);
  const s = unico();
  const api = await apiCocina(playwright, /** @type {string} */ (baseURL));
  const plato = await crearPlato(api, `Plato Cantidad ${s}`, 10000);
  await page.goto('/');

  // La portada: Todo primero, Bebidas al final
  const chips = page.locator('.row .chip.ct');
  await expect(chips.first()).toHaveText('Todo');
  await expect(chips.last()).toHaveText('Bebidas');

  // Contador: 1 -> 3 -> 2 y el pre-ticket multiplica
  await tarjetaPlato(page, plato.nombre).getByRole('button', { name: 'Elegir y personalizar' }).click();
  await expect(page.getByLabel('Cantidad elegida')).toHaveText('1');
  await expect(page.getByRole('button', { name: 'Menos' })).toBeDisabled();
  await page.getByRole('button', { name: 'Más' }).click();
  await page.getByRole('button', { name: 'Más' }).click();
  await page.getByRole('button', { name: 'Menos' }).click();
  await expect(page.getByLabel('Cantidad elegida')).toHaveText('2');
  await page.getByRole('button', { name: /^Unica · / }).click();
  await page.getByRole('button', { name: 'Agregar', exact: true }).click();
  const ticket = page.locator('aside.tk');
  await expect(ticket).toContainText(`2 × ${plato.nombre}`);
  await expect(ticket).toContainText('$20.000');

  await quitarPlato(api, plato.id);
  await api.ctx.dispose();
});
