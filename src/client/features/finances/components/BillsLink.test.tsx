import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ptBR } from '../../../i18n/pt-BR';
import { ThemeProvider } from '../../../theme/ThemeProvider';
import { BillsLink } from './BillsLink';

vi.mock('../hooks/useBills', () => ({
  useBillsDownloaded: () => true,
  useBillAttention: () => undefined,
}));

describe('FIN-21: the way to Contas a pagar', () => {
  it('does not say nothing is due while the bills are still being read from the phone', () => {
    render(
      <ThemeProvider themeId="tema-a">
        <MemoryRouter>
          <BillsLink timeZone="America/Sao_Paulo" />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByRole('link', { name: ptBR.payables.title })).toBeTruthy();
    expect(screen.queryByText(ptBR.payables.attention(0, 0))).toBeNull();
  });
});
