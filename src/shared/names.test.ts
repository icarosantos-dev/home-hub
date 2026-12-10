import { describe, expect, it } from 'vitest';
import { cleanName } from './names';

describe('cleanName', () => {
  it('trims and collapses spaces, keeping accents and case', () => {
    expect(cleanName('  Pão \t de   Ló \n')).toBe('Pão de Ló');
  });
});
