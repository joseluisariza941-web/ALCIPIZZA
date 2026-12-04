import { describe, expect, it } from 'vitest';
import { categoriasMenu, lineaSalsasQuitadas, salsasQuitadas } from './menu.js';

describe('categoriasMenu', () => {
  it('pone "Todo" primero, las comidas en su orden y "Bebidas" siempre de última', () => {
    const platos = ['Bebidas', 'Pizzas', 'Hamburguesas', 'Bebidas', 'Arepas', 'Tacos', 'Perros', 'Salchipapas'].map(categoria => ({ categoria }));
    expect(categoriasMenu(platos)).toEqual(['Todo', 'Pizzas', 'Hamburguesas', 'Arepas', 'Tacos', 'Perros', 'Salchipapas', 'Bebidas']);
  });
  it('sin bebidas no inventa la categoría y sin platos solo queda "Todo"', () => {
    expect(categoriasMenu([{ categoria: 'Pizzas' }])).toEqual(['Todo', 'Pizzas']);
    expect(categoriasMenu([])).toEqual(['Todo']);
  });
});

describe('salsas quitadas', () => {
  it('son las que ofrece el plato menos las elegidas', () => {
    expect(salsasQuitadas({ salsas: ['Salsa Rosada', 'Salsa BBQ', 'Ketchup'] }, ['Ketchup'])).toEqual(['Salsa Rosada', 'Salsa BBQ']);
    expect(salsasQuitadas({ salsas: ['Ketchup'] }, ['Ketchup'])).toEqual([]);
    expect(salsasQuitadas({}, [])).toEqual([]);
  });
  it('la línea del ticket sale como "Sin Salsa A, Salsa B."', () => {
    expect(lineaSalsasQuitadas(['Salsa Rosada', 'Salsa BBQ'])).toBe('Sin Salsa Rosada, Salsa BBQ.');
    expect(lineaSalsasQuitadas([])).toBe('');
    expect(lineaSalsasQuitadas(undefined)).toBe('');
  });
});
