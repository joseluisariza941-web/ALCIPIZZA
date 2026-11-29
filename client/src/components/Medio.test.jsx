import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import Medio, { esVideo } from './Medio.jsx';

describe('Medio', () => {
  it('detecta videos', () => {
    expect(esVideo('data:video/mp4;base64,AAA')).toBe(true);
    expect(esVideo('/x/a.webm')).toBe(true);
    expect(esVideo('data:image/gif;base64,AAA')).toBe(false);
    expect(esVideo(null)).toBe(false);
  });
  it('dibuja <video> para video e <img> para el resto', () => {
    const { container, rerender } = render(<Medio src="data:video/mp4;base64,AAA" alt="Pizza" />);
    expect(container.querySelector('video')).toBeTruthy();
    expect(container.querySelector('video').loop).toBe(true);
    rerender(<Medio src="data:image/gif;base64,AAA" alt="Pizza" />);
    expect(container.querySelector('img')).toBeTruthy();
    expect(container.querySelector('video')).toBeNull();
  });
  it('usa el tipo cuando la dirección corta no dice qué es (plato con video)', () => {
    const { container } = render(<Medio src="/api/public/medios/plato/3?v=1" tipo="video" alt="Pizza" />);
    expect(container.querySelector('video')).toBeTruthy();
  });
});
