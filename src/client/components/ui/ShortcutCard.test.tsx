import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { ShortcutCard } from './ShortcutCard';

describe('TEMA-01: the shortcut card of Início', () => {
  it('is a link to its screen, with the icon hidden from screen readers and the two lines of text', () => {
    render(
      <ThemeProvider themeId="tema-a">
        <MemoryRouter>
          <ShortcutCard
            to="/compras"
            icon="shopping"
            title="Compras"
            subtitle="2 itens para comprar"
          />
        </MemoryRouter>
      </ThemeProvider>,
    );

    const link = screen.getByRole('link', { name: /Compras/u });
    expect(link.getAttribute('href')).toBe('/compras');
    expect(link.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByText('2 itens para comprar')).toBeTruthy();
  });

  it('can carry its own accessible name, for the screens that say more than the two lines', () => {
    render(
      <ThemeProvider themeId="tema-a">
        <MemoryRouter>
          <ShortcutCard
            to="/afazeres"
            icon="chores"
            title="Afazeres"
            subtitle="Nada para hoje"
            label="Afazeres Nada para hoje"
          />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByRole('link', { name: 'Afazeres Nada para hoje' })).toBeTruthy();
  });
});
