import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CardList } from './CardList';

describe('TEMA-01: the list drawn as a single card', () => {
  it('is a named list whose rows are its children', () => {
    render(
      <CardList label="Itens">
        <li>Arroz</li>
        <li>Banana</li>
      </CardList>,
    );

    const list = screen.getByRole('list', { name: 'Itens' });
    expect(Array.from(list.children, (row) => row.textContent)).toEqual(['Arroz', 'Banana']);
  });

  it('draws the keyboard focus of its rows inward, since the rounded corners clip what is outside', () => {
    render(
      <CardList label="Itens">
        <li>
          <button type="button">Arroz</button>
        </li>
      </CardList>,
    );

    expect(screen.getByRole('list').className).toContain(
      '[&_:focus-visible]:outline-offset-[-2px]',
    );
  });
});
