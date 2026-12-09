import { describe, expect, it } from 'vitest';
import { toCsv } from './csv';

describe('toCsv', () => {
  it('GER-05: writes a header and one line per row, with empty cells for null', () => {
    const csv = toCsv(
      ['id', 'name', 'quantity'],
      [
        { id: 'a', name: 'Arroz', quantity: 2 },
        { id: 'b', name: 'Feijão', quantity: null },
      ],
    );

    expect(csv).toBe('id,name,quantity\r\na,Arroz,2\r\nb,Feijão,\r\n');
  });

  it('GER-05: quotes cells with commas, quotes or line breaks', () => {
    const csv = toCsv(['name'], [{ name: 'a,b' }, { name: 'diz "oi"' }, { name: 'x\ny' }]);

    expect(csv).toBe('name\r\n"a,b"\r\n"diz ""oi"""\r\n"x\ny"\r\n');
  });

  it('SEG-03: a text that a spreadsheet would run as a formula gets a leading apostrophe', () => {
    const csv = toCsv(
      ['name'],
      [{ name: '=1+1' }, { name: '+cmd' }, { name: '-2' }, { name: '@SUM(A1)' }, { name: '\tx' }],
    );

    expect(csv).toBe("name\r\n'=1+1\r\n'+cmd\r\n'-2\r\n'@SUM(A1)\r\n'\tx\r\n");
  });

  it('GER-05: numbers, even negative ones, are left alone', () => {
    expect(toCsv(['n'], [{ n: -3 }, { n: 0.5 }])).toBe('n\r\n-3\r\n0.5\r\n');
  });
});
