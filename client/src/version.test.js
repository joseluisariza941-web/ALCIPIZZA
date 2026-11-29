import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { vigilarVersion, scriptDe } from './version.js';

const pagina = src => `<html><head><script type="module" crossorigin src="${src}"></script></head></html>`;
const respuesta = src => ({ text: async () => pagina(src) });
let parar;

beforeEach(() => {
  vi.useFakeTimers();
  document.head.innerHTML = '<script type="module" src="/assets/index-aaa.js"></script>';
  document.body.innerHTML = '';
});
afterEach(() => { parar?.(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const avanzar = () => vi.advanceTimersByTimeAsync(5 * 60 * 1000);
const aviso = () => document.getElementById('aviso-version');

describe('vigilarVersion', () => {
  it('extrae el script del html', () => {
    expect(scriptDe(pagina('/assets/index-bbb.js'))).toBe('/assets/index-bbb.js');
    expect(scriptDe('<html></html>')).toBeNull();
  });
  it('mismo script: no avisa', async () => {
    const f = vi.fn().mockResolvedValue(respuesta('/assets/index-aaa.js'));
    vi.stubGlobal('fetch', f);
    parar = vigilarVersion();
    await avanzar();
    expect(f).toHaveBeenCalledWith('/index.html', { cache: 'no-store' });
    expect(aviso()).toBeNull();
  });
  it('script distinto: avisa una sola vez', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respuesta('/assets/index-bbb.js')));
    parar = vigilarVersion();
    await avanzar(); await avanzar();
    expect(document.querySelectorAll('#aviso-version')).toHaveLength(1);
    expect(aviso().textContent).toContain('Hay una nueva versión disponible');
  });
  it('error de red: no hace nada', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('sin red')));
    parar = vigilarVersion();
    await avanzar();
    expect(aviso()).toBeNull();
  });
  it('al volver a ser visible revisa', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respuesta('/assets/index-bbb.js')));
    parar = vigilarVersion();
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(aviso()).not.toBeNull();
  });
  it('vite:preloadError avisa', () => {
    parar = vigilarVersion();
    window.dispatchEvent(new Event('vite:preloadError'));
    expect(aviso()).not.toBeNull();
  });
  it('sin script con hash no hace nada', async () => {
    document.head.innerHTML = '';
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    parar = vigilarVersion();
    await avanzar();
    expect(f).not.toHaveBeenCalled();
  });
  it('Recargar llama a location.reload', () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    parar = vigilarVersion();
    window.dispatchEvent(new Event('vite:preloadError'));
    aviso().querySelector('button').click();
    expect(reload).toHaveBeenCalled();
  });
});
