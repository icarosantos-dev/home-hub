import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App', () => {
  it('GER-06: shows the configured app name as the page heading', () => {
    render(<App appName="Casa" />);

    expect(screen.getByRole('heading', { level: 1, name: 'Casa' })).toBeTruthy();
  });

  it('GER-06: shows the hello message from the i18n catalog', () => {
    render(<App appName="Casa" />);

    expect(screen.getByText('Tudo pronto por aqui.')).toBeTruthy();
  });
});
