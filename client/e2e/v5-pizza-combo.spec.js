// @ts-check
// Ola 4 v5 · Pizza "Mitad y mitad" (cocina activa los tipos, el cliente combina) y combo personalizado.
import { expect, test } from '@playwright/test';
import { apiCocina, apiCliente, enviarPedidoCliente, sesionCocina, tarjetaCocina, tarjetaPlato, unico } from './ayuda-v3.js';

test.describe.configure({ mode: 'serial' });

test('pizza: cocina activa dos tipos; el cliente pide una Mediana Mitad y mitad Mexicana / Hawaiana por $37.000', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const s = unico();

  // Cocina activa Mexicana y Hawaiana
  await sesionCocina(page);
  await page.goto('/cocina/comidas');
  for (const t of ['Mexicana', 'Hawaiana']) {
    await page.getByRole('button', { name: `Activar Pizza ${t}` }).click();
    await expect(page.getByText(`Pizza ${t} activada`)).toBeVisible();
  }

  // El cliente arma la mitad y mitad
  const cliente = await browser.newContext({ reducedMotion: 'reduce' });
  const web = await cliente.newPage();
  await web.goto('/');
  await tarjetaPlato(web, 'Pizza Mexicana').getByRole('button', { name: 'Elegir y personalizar' }).click();
  await web.getByRole('button', { name: /^Mediana · \$37\.000/ }).click();
  await web.getByRole('button', { name: 'Mitad y mitad' }).click();
  await expect(web.getByRole('button', { name: 'Agregar', exact: true })).toBeDisabled(); // falta elegir el segundo tipo
  await web.getByRole('button', { name: /Hawaiana/ }).click();
  await expect(web.getByRole('button', { name: 'Agregar', exact: true })).toBeEnabled();

  // "¿Qué lleva?": unión sin repetidos y sin salsas
  const modal = web.locator('.card', { has: web.getByText('¿Qué lleva?') }).last();
  await expect(modal.getByText('¿Qué lleva?')).toBeVisible();
  await expect(modal.getByText('Salsas', { exact: false })).toHaveCount(0);
  const chips = (await modal.locator('.chip.ig').allTextContents()).map(t => t.trim());
  expect(new Set(chips).size).toBe(chips.length);
  for (const k of ['Carne', 'Chorizo', 'Piña', 'Jamón', 'Queso']) expect(chips).toContain(k);
  expect(chips.filter(c => c === 'Queso')).toHaveLength(1);
  await web.getByRole('button', { name: 'Agregar', exact: true }).click();

  const ticket = web.locator('aside.tk');
  await expect(ticket).toContainText('Mitad y mitad: Mexicana / Hawaiana');
  await expect(ticket).toContainText('$37.000');
  const { id } = await enviarPedidoCliente(web, `Pizza ${s}`);
  await expect(web.getByText('Mitad y mitad: Mexicana / Hawaiana').first()).toBeVisible();
  await expect(web.getByText('$37.000').first()).toBeVisible();
  await cliente.close();

  // Llega a cocina con preparación y sabores
  await page.goto('/cocina');
  const t = tarjetaCocina(page, id);
  await expect(t).toContainText('Mitad y mitad: Mexicana / Hawaiana');
  await expect(t).toContainText('$37.000');
});

test('combo personalizado: se quita un ingrediente y una salsa de un plato, con comentario; se ve en el pre-ticket y en cocina', async ({ page, browser, playwright, baseURL }) => {
  test.setTimeout(150_000);
  const s = unico();
  const api = await apiCocina(playwright, /** @type {string} */ (baseURL));
  const menu = (await (await apiCliente(playwright, /** @type {string} */ (baseURL))).get('/api/menu')).datos;
  const plato = menu.find(/** @param {any} p */ p => p.ingredientes?.length && p.salsas?.length && !p.esPizza && !/bebida/i.test(p.categoria));
  expect(plato, 'un plato con ingredientes y salsas').toBeTruthy();
  const nombreCombo = `Combo E2E ${s}`;
  const r = await api.post('/api/combos', {
    nombre: nombreCombo, precio: 30000, platos: [{ platoId: plato.id, varianteId: plato.variantes[0].id, cantidad: 1 }],
  });
  expect(r.status, JSON.stringify(r.datos)).toBe(201);
  const ing = plato.ingredientes[0], salsa = plato.salsas[0];

  const cliente = await browser.newContext({ reducedMotion: 'reduce' });
  const web = await cliente.newPage();
  await web.goto('/');
  await web.locator('.combo', { has: web.getByRole('heading', { name: nombreCombo, exact: true }) }).getByRole('button', { name: 'Personalizar combo' }).click();
  const dlg = web.getByRole('dialog', { name: `Personalizar ${nombreCombo}` });
  await dlg.getByRole('button', { name: ing, exact: true }).click(); // quita el ingrediente
  await dlg.getByRole('button', { name: salsa, exact: true }).click(); // apaga la salsa
  await dlg.getByLabel(`Comentario para ${plato.nombre}`).fill('bien asada');
  await dlg.getByRole('button', { name: 'Agregar combo' }).click();

  const ticket = web.locator('aside.tk');
  await expect(ticket).toContainText(nombreCombo);
  await expect(ticket).toContainText(`Sin ${ing}`);
  await expect(ticket).toContainText(`Sin ${salsa}.`);
  await expect(ticket).toContainText('bien asada');
  const { id } = await enviarPedidoCliente(web, `Combo ${s}`);
  await cliente.close();

  // Cocina lo ve con lo quitado
  await sesionCocina(page);
  await page.goto('/cocina');
  const t = tarjetaCocina(page, id);
  await expect(t).toContainText(nombreCombo);
  await expect(t).toContainText(`Sin ${ing}`);
  await expect(t).toContainText(`Sin ${salsa}.`);
  await expect(t).toContainText('bien asada');

  await api.ctx.dispose();
});
