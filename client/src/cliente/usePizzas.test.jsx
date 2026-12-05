import { describe, expect, it } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { usePizzas } from './usePizzas.js';
import { mockApi } from '../test/helpers.jsx';

describe('usePizzas', () => {
  it('carga tamaños, preparaciones y tipos de /api/public/pizzas', async () => {
    mockApi({ 'GET /api/public/pizzas': { tamanos: [{ id: 1 }], preparaciones: [{ id: 2, nombre: 'Mitad y mitad', sabores: 2 }], tipos: [{ platoId: 3, nombre: 'Pizza X', ingredientes: [] }] } });
    const { result } = renderHook(() => usePizzas());
    expect(result.current.preparaciones).toEqual([]);
    await waitFor(() => expect(result.current.preparaciones).toHaveLength(1));
    expect(result.current.tipos[0].platoId).toBe(3);
  });

  it('si la API falla deja los datos vacíos (la pizza se pide completa)', async () => {
    mockApi({});
    const { result } = renderHook(() => usePizzas());
    await new Promise(r => setTimeout(r, 20));
    expect(result.current.preparaciones).toEqual([]);
  });
});
