import { describe, expect, it } from 'vitest';
import { MEMBER_COLORS } from '../member-colors';
import { THEME_IDS } from '../theme-ids';
import { displayNameSchema, MAX_DISPLAY_NAME_LENGTH, updateProfileSchema } from './profile';

describe('displayNameSchema', () => {
  it('AUTH-04: trims the name and keeps accents, spaces inside and emoji', () => {
    expect(displayNameSchema.parse('  Maria José 🌸  ')).toBe('Maria José 🌸');
  });

  it('SEG-02: accepts exactly the longest allowed name and refuses one more character', () => {
    expect(displayNameSchema.safeParse('a'.repeat(MAX_DISPLAY_NAME_LENGTH)).success).toBe(true);
    expect(displayNameSchema.safeParse('a'.repeat(MAX_DISPLAY_NAME_LENGTH + 1)).success).toBe(
      false,
    );
  });

  it('SEG-02: refuses an empty name, one that is only spaces, and one that is not text', () => {
    expect(displayNameSchema.safeParse('').success).toBe(false);
    expect(displayNameSchema.safeParse('   ').success).toBe(false);
    expect(displayNameSchema.safeParse(42).success).toBe(false);
  });

  it.each(['\u0000', '\n', '\t', '\u007f', '\u0085'])(
    'SEG-02: refuses a name with the control character %j inside',
    (character) => {
      expect(displayNameSchema.safeParse(`Nome${character}Novo`).success).toBe(false);
    },
  );

  it('SEG-02: the length is counted after trimming, so padding cannot push a name over the limit', () => {
    const padded = ` ${'a'.repeat(MAX_DISPLAY_NAME_LENGTH)} `;

    expect(displayNameSchema.parse(padded)).toHaveLength(MAX_DISPLAY_NAME_LENGTH);
  });
});

describe('updateProfileSchema', () => {
  it('AUTH-04, TEMA-01: accepts each field alone and all of them together', () => {
    expect(updateProfileSchema.safeParse({ displayName: 'Nome' }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ color: MEMBER_COLORS[0] }).success).toBe(true);
    expect(updateProfileSchema.safeParse({ theme: { themeId: THEME_IDS[0] } }).success).toBe(true);
    expect(
      updateProfileSchema.safeParse({
        displayName: 'Nome',
        color: MEMBER_COLORS[1],
        theme: { themeId: THEME_IDS[1] },
      }).success,
    ).toBe(true);
  });

  it.each(MEMBER_COLORS)('TEMA-03: accepts the fixed color %s', (color) => {
    expect(updateProfileSchema.safeParse({ color }).success).toBe(true);
  });

  it.each(THEME_IDS)('TEMA-01: accepts the shipped theme %s', (themeId) => {
    expect(updateProfileSchema.safeParse({ theme: { themeId } }).success).toBe(true);
  });

  it('SEG-02: refuses an empty body, because a request that changes nothing is a mistake', () => {
    expect(updateProfileSchema.safeParse({}).success).toBe(false);
  });

  it.each([
    ['an unknown field', { displayName: 'Nome', role: 'admin' }],
    ['a member id', { id: 'u2', displayName: 'Nome' }],
    ['a household id', { householdId: 'h2', color: MEMBER_COLORS[0] }],
    ['an unknown theme', { theme: { themeId: 'tema-z' } }],
    ['extra data inside the theme', { theme: { themeId: THEME_IDS[0], css: 'body{}' } }],
    ['a theme without an id', { theme: {} }],
    ['a theme that is a string', { theme: THEME_IDS[0] }],
    ['a color outside the fixed ones', { color: '#ff0000' }],
    ['a color in another case', { color: MEMBER_COLORS[0].toUpperCase() }],
    ['a color that is not text', { color: 1 }],
    ['a valid name next to a bad color', { displayName: 'Nome', color: 'red' }],
    ['null instead of an object', null],
  ])('SEG-02: refuses %s', (_name, body) => {
    expect(updateProfileSchema.safeParse(body).success).toBe(false);
  });

  it('AUTH-04: returns the trimmed name', () => {
    expect(updateProfileSchema.parse({ displayName: '  Nome  ' })).toEqual({ displayName: 'Nome' });
  });
});
