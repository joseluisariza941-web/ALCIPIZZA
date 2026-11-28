import { describe, expect, it } from 'vitest';
import { leerImagen } from './imagen.js';

describe('leerImagen', () => {
  it('conserva los GIF sin recomprimir (no pierde la animación)', async () => {
    const gif = new File([new Uint8Array([71, 73, 70, 56, 57, 97])], 'promo.gif', { type: 'image/gif' });
    const url = await leerImagen(gif, 520, 'image/jpeg', 0.8);
    expect(url).toMatch(/^data:image\/gif;base64,/);
  });
});
