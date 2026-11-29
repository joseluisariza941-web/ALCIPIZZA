import { afterEach, describe, expect, it, vi } from 'vitest';
import { REDES_INICIALES, redesDe, urlSegura } from './redes.js';
import { PALETA_MESAS, colorMesa, coloresBody, mesaDe } from './mesas.js';
import { faltaMinimo, minimoDomicilio, textoMinimo } from './domicilio.js';
import { MAX_AUDIO, configBody, errorAudio, nombreSonido } from '../cocina/ajustes.js';
import { SONIDOS, beep, esPropio, fijarSonido } from '../cocina/sonido.js';
import { mockApi } from '../test/helpers.jsx';

describe('redes', () => {
  it('trae los enlaces por defecto del local', () => {
    expect(REDES_INICIALES).toEqual({
      facebook: 'https://www.facebook.com/alcipi',
      instagram: 'https://www.instagram.com/alci.pizza/',
      ubicacionTexto: 'Calle 4, Güepsa, Santander',
      ubicacionUrl: 'https://maps.app.goo.gl/RMeGi2dnmzTygJXh7',
      resenaUrl: 'https://search.google.com/local/writereview?placeid=ChIJYwNZh537QY4RdLwPcOnLwBU',
    });
  });

  it('urlSegura solo admite https', () => {
    expect(urlSegura('https://a.co/x')).toBe(true);
    expect(urlSegura('http://a.co')).toBe(false);
    expect(urlSegura('javascript:alert(1)')).toBe(false);
    expect(urlSegura('')).toBe(false);
    expect(urlSegura(null)).toBe(false);
  });

  it('redesDe completa lo que falta y respeta un campo vaciado', () => {
    expect(redesDe(undefined)).toEqual(REDES_INICIALES);
    expect(redesDe({ redes: { facebook: 'https://f.co' } }).instagram).toBe(REDES_INICIALES.instagram);
    expect(redesDe({ redes: { facebook: 'https://f.co' } }).facebook).toBe('https://f.co');
    expect(redesDe({ redes: { instagram: '' } }).instagram).toBe('');
    expect(redesDe({ redes: [] })).toEqual(REDES_INICIALES);
  });
});

describe('colores de mesa', () => {
  it('usa el color elegido y si no uno de la paleta según el número', () => {
    expect(colorMesa(2, { 2: '#AABBCC' })).toBe('#aabbcc');
    expect(colorMesa(1, {})).toBe(PALETA_MESAS[0]);
    expect(colorMesa(9, {})).toBe(PALETA_MESAS[0]);
    expect(colorMesa(3, { 3: 'rojo' })).toBe(PALETA_MESAS[2]);
    expect(colorMesa(3, [])).toBe(PALETA_MESAS[2]);
    expect(colorMesa(3, null)).toBe(PALETA_MESAS[2]);
  });

  it('mesaDe lee el número del destino o del campo mesa', () => {
    expect(mesaDe('Mesa 3')).toBe(3);
    expect(mesaDe('En el local · Mesa 12')).toBe(12);
    expect(mesaDe('Domicilio')).toBeNull();
    expect(mesaDe('Domicilio', null)).toBeNull();
    expect(mesaDe('', 5)).toBe(5);
  });

  it('coloresBody deja solo mesas existentes con #rrggbb válido', () => {
    expect(coloresBody({ 1: '#FF0000', 2: 'azul', 9: '#00ff00' }, 3)).toEqual({ 1: '#ff0000' });
    expect(coloresBody([], 3)).toEqual({});
  });
});

describe('domicilio mínimo', () => {
  it('0 o vacío significa sin mínimo', () => {
    expect(minimoDomicilio('')).toBe(0);
    expect(minimoDomicilio(undefined)).toBe(0);
    expect(minimoDomicilio('15000')).toBe(15000);
    expect(faltaMinimo(100, 0)).toBe(false);
    expect(faltaMinimo(100, '')).toBe(false);
    expect(textoMinimo(0)).toBe('');
  });

  it('falta mínimo solo si el subtotal es menor', () => {
    expect(faltaMinimo(14999, 15000)).toBe(true);
    expect(faltaMinimo(15000, 15000)).toBe(false);
  });

  it('textoMinimo dice "Domicilios a partir de $X"', () => {
    expect(textoMinimo(15000)).toMatch(/^Domicilios a partir de \$\s?15\.000$/);
  });
});

describe('configBody (ola 4)', () => {
  const base = { n: 'A', mesas: 3 };

  it('normaliza el mínimo de domicilio, los colores y las redes', () => {
    const b = configBody({
      ...base, domicilioMinimo: '12000.4', mesaColores: { 1: '#AA0000', 2: 'x', 7: '#00ff00' },
      redes: { facebook: ' https://f.co ', instagram: '', ubicacionTexto: ' Aquí ', ubicacionUrl: 'https://m.co', resenaUrl: undefined },
    });
    expect(b.domicilioMinimo).toBe(12000);
    expect(b.mesaColores).toEqual({ 1: '#aa0000' });
    expect(b.redes).toEqual({ facebook: 'https://f.co', instagram: '', ubicacionTexto: 'Aquí', ubicacionUrl: 'https://m.co', resenaUrl: '' });
  });

  it('un mínimo vacío o negativo queda en 0 y no agrega claves que no vienen', () => {
    expect(configBody({ ...base, domicilioMinimo: '' }).domicilioMinimo).toBe(0);
    expect(configBody({ ...base, domicilioMinimo: -5 }).domicilioMinimo).toBe(0);
    const b = configBody(base);
    expect(b).not.toHaveProperty('domicilioMinimo');
    expect(b).not.toHaveProperty('redes');
  });
});

describe('audio de sonidos', () => {
  it('errorAudio acepta mp3, wav y ogg de hasta 8 MB', () => {
    expect(errorAudio({ name: 'a.mp3', type: 'audio/mpeg', size: 1000 })).toBe('');
    expect(errorAudio({ name: 'a.WAV', type: '', size: 1000 })).toBe('');
    expect(errorAudio({ name: 'a.ogg', type: 'audio/ogg', size: MAX_AUDIO })).toBe('');
  });

  it('errorAudio rechaza otros formatos y archivos grandes con mensajes claros', () => {
    expect(errorAudio({ name: 'a.txt', type: 'text/plain', size: 10 })).toMatch(/MP3, WAV u OGG/);
    expect(errorAudio({ name: 'a.mp3', type: 'audio/mpeg', size: MAX_AUDIO + 1 })).toMatch(/8 MB/);
  });

  it('nombreSonido quita la extensión y recorta a 60', () => {
    expect(nombreSonido('Campana nueva.mp3')).toBe('Campana nueva');
    expect(nombreSonido('x'.repeat(80) + '.wav')).toHaveLength(60);
  });
});

describe('sonido propio', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('esPropio reconoce solo u<número>', () => {
    expect(esPropio('u12')).toBe(true);
    expect(esPropio('campana')).toBe(false);
    expect(esPropio('u')).toBe(false);
    expect(esPropio(undefined)).toBe(false);
  });

  it('fijarSonido descarga el audio propio y beep lo reproduce', async () => {
    const f = mockApi({ 'GET /api/sonidos/77/audio': { id: 77, mime: 'audio/mpeg', audioUrl: 'data:audio/mpeg;base64,AAAA' } });
    const play = vi.fn(() => Promise.resolve());
    const urls = [];
    vi.stubGlobal('Audio', function (u) { urls.push(u); return { play }; });
    fijarSonido('u77');
    await vi.waitFor(() => expect(f).toHaveBeenCalled());
    beep();
    await vi.waitFor(() => expect(play).toHaveBeenCalled());
    expect(urls).toEqual(['data:audio/mpeg;base64,AAAA']);
    fijarSonido(SONIDOS[0].id);
  });

  it('si el audio propio falla, suena el tono integrado', async () => {
    mockApi({});
    const osc = vi.fn(() => ({ connect: vi.fn(), start: vi.fn(), stop: vi.fn(), frequency: {} }));
    vi.stubGlobal('AudioContext', function () { return { createOscillator: osc, createGain: () => ({ connect: vi.fn(), gain: {} }), destination: {}, currentTime: 0 }; });
    beep('u999');
    await vi.waitFor(() => expect(osc).toHaveBeenCalled());
  });
});
