import { describe, expect, it } from 'vitest';
import { MAX_AMOUNT_CENTS, formatCents, formatCentsForInput, parseCents } from './money';

describe('FIN-01: reading an amount typed in pt-BR', () => {
  it.each([
    ['0', 0],
    ['50', 5000],
    ['50,5', 5050],
    ['50,05', 5005],
    ['1.234,56', 123456],
    ['1234,56', 123456],
    ['1.000.000', 100000000],
    ['12.345', 1234500],
    ['  12,30  ', 1230],
    ['-50', -5000],
    ['-0,01', -1],
    ['0,29', 29],
  ])('reads %j as %i cents', (text, cents) => {
    expect(parseCents(text)).toBe(cents);
  });

  it('never gives a negative zero', () => {
    expect(Object.is(parseCents('-0'), 0)).toBe(true);
  });

  it.each([
    '',
    '   ',
    'abc',
    '12,345',
    '12.5',
    '1.23,00',
    '1234.567',
    '12,',
    ',5',
    '--5',
    '5-',
    '1 000',
    '1e3',
    'R$ 10',
    'x10',
    '10x',
  ])('refuses %j', (text) => {
    expect(parseCents(text)).toBeNull();
  });

  it('SEG-02: accepts the largest amount and refuses one cent more, either sign', () => {
    expect(MAX_AMOUNT_CENTS).toBe(1_000_000_000);
    expect(parseCents('10.000.000,00')).toBe(MAX_AMOUNT_CENTS);
    expect(parseCents('-10.000.000,00')).toBe(-MAX_AMOUNT_CENTS);
    expect(parseCents('10.000.000,01')).toBeNull();
    expect(parseCents('-10.000.000,01')).toBeNull();
  });
});

describe('GER-01: showing an amount', () => {
  const plain = (text: string) => text.replaceAll(/\s/gu, ' ');

  it('shows cents as Brazilian reais', () => {
    expect(plain(formatCents(123456))).toBe('R$ 1.234,56');
    expect(plain(formatCents(-5))).toBe('-R$ 0,05');
    expect(plain(formatCents(0))).toBe('R$ 0,00');
  });

  it('writes the amount back for an input, without sign or currency', () => {
    expect(formatCentsForInput(123456)).toBe('1.234,56');
    expect(formatCentsForInput(-5000)).toBe('50,00');
  });
});
