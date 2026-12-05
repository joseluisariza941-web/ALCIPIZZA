// @ts-check
// Ola 4 v5 · Ayudante de cocina: cocina lo crea en Personal; el ayudante solo ve Pedidos (sin precios ni cobro) y los marca.
import { expect, test } from '@playwright/test';
import { entrar, USUARIOS } from './ayuda.js';
import { apiCocina, crearPlato, pedidoWebApi, apiCliente, quitarPlato, sesionCocina, unico } from './ayuda-v3.js';

test('cocina crea un ayudante; entra, solo ve pedidos sin precios ni cobro y los marca preparando y listo', async ({ page, browser, playwright, baseURL }) => {
  test.setTimeout(150_000);
  const s = unico();
  const usuario = `ayu${s}`;
  const clave = 'Ayudante-Prueba-123';
  const cocinaApi = await apiCocina(playwright, /** @type {string} */ (baseURL));
  const plato = await crearPlato(cocinaApi, `Plato Ayudante ${s}`, 12345);
  const cliente = await apiCliente(playwright, /** @type {string} */ (baseURL));
  const { id } = await pedidoWebApi(cliente, plato, { cliente: `Cliente Ayu ${s}` });

  // Cocina crea el usuario en Personal
  await sesionCocina(page);
  await page.goto('/cocina/personal');
  await page.getByPlaceholder('Nombre', { exact: true }).fill(`Ayudante ${s}`);
  await page.getByPlaceholder('Usuario', { exact: true }).fill(usuario);
  await page.getByPlaceholder('Contraseña', { exact: true }).fill(clave);
  await page.getByLabel('Rol').selectOption('ayudante');
  await page.getByRole('button', { name: 'Agregar ayudante' }).click();

  // El ayudante entra en otra sesión
  const otra = await (await browser.newContext({ reducedMotion: 'reduce' })).newPage();
  await entrar(otra, { usuario, inicial: clave, nueva: 'Ayudante-Nueva-2026' });
  await expect(otra).toHaveURL(/\/ayudante/);
  const tarjeta = otra.locator('.tk', { has: otra.getByRole('heading', { name: `#${id}`, exact: true }) });
  await expect(tarjeta).toContainText(plato.nombre);
  // Sin precios, sin cobro, sin pestañas de administración
  await expect(otra.locator('[data-testid="pagina-ayudante"]')).not.toContainText('$');
  await expect(otra.getByRole('button', { name: /Confirmar pago|Cobrar/ })).toHaveCount(0);
  for (const t of ['Inventario', 'Reporte', 'Ajustes', 'Personal']) await expect(otra.getByRole('button', { name: t, exact: true })).toHaveCount(0);
  await otra.goto('/cocina');
  await expect(otra).not.toHaveURL(/\/cocina$/);
  await otra.goto('/ayudante');

  // Marca en preparación y listo
  const t2 = otra.locator('.tk', { has: otra.getByRole('heading', { name: `#${id}`, exact: true }) });
  await t2.getByRole('button', { name: 'Preparar' }).click();
  await expect(t2.getByRole('button', { name: /Finalizar y avisar/ })).toBeVisible();
  await t2.getByRole('button', { name: /Finalizar y avisar/ }).click();
  await expect(otra.locator('.tk', { has: otra.getByRole('heading', { name: `#${id}`, exact: true }) }).getByRole('button')).toHaveCount(0);

  // Cocina lo ve listo
  await page.goto('/cocina');
  await expect(page.locator('.tk', { has: page.getByRole('heading', { name: `#${id}`, exact: true }) })).toBeVisible();
  const r = await cocinaApi.get(`/api/pedidos?desde=2000-01-01T00:00:00Z`);
  expect(r.datos.find(/** @param {any} p */ p => p.id === id).estado).toBe('listo');

  await otra.context().close();
  await quitarPlato(cocinaApi, plato.id);
  await cocinaApi.ctx.dispose();
});
