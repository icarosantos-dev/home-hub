import { describe, expect, it } from 'vitest';
import { MEMBER_COLORS } from './member-colors';
import {
  addTagName,
  MAX_TAG_NAME_LENGTH,
  MAX_TAGS_PER_TRANSACTION,
  parseTagIds,
  suggestTags,
  tagColor,
  tagId,
  tagKey,
  visibleTags,
  type Tag,
} from './tags';

/** A tag with the given fields replaced. */
function tag(overrides: Partial<Tag>): Tag {
  return {
    id: 't',
    name: 'Viagem',
    name_key: 'viagem',
    color: '#455a64',
    archived_at: null,
    ...overrides,
  };
}

describe('FIN-07: tag key', () => {
  it('ignores case, accents and extra spaces, so "Férias  da Praia" and "ferias da praia" are one tag', () => {
    expect(tagKey('Férias  da Praia ')).toBe('ferias da praia');
    expect(tagKey('ferias da praia')).toBe('ferias da praia');
  });

  it('is empty for a blank text', () => {
    expect(tagKey('   ')).toBe('');
  });
});

describe('FIN-07: tag id', () => {
  /** The id of "viagem" for household h1, as first released. */
  const PINNED_ID = '6d45d29e-f043-5c4f-bc7e-4d09a485fdde';

  it('is the same on every device for the same household and key', () => {
    expect(tagId('h1', 'viagem')).toBe(tagId('h1', 'viagem'));
  });

  it('differs between households and between keys', () => {
    expect(tagId('h1', 'viagem')).not.toBe(tagId('h2', 'viagem'));
    expect(tagId('h1', 'viagem')).not.toBe(tagId('h1', 'reforma'));
  });

  it('never changes once released: a changed id would duplicate every tag', () => {
    expect(tagId('h1', 'viagem')).toBe(PINNED_ID);
  });
});

describe('FIN-07: tag color', () => {
  it('is one of the member colors and is the same for the same key', () => {
    expect(MEMBER_COLORS).toContain(tagColor('viagem'));
    expect(tagColor('viagem')).toBe(tagColor('viagem'));
  });

  it('spreads different keys over more than one color', () => {
    const colors = new Set(['viagem', 'reforma', 'natal', 'escola', 'pets', 'festa'].map(tagColor));
    expect(colors.size).toBeGreaterThan(1);
  });
});

describe('FIN-07: limits', () => {
  it('are short enough for a chip on a 360 px screen', () => {
    expect(MAX_TAG_NAME_LENGTH).toBe(30);
    expect(MAX_TAGS_PER_TRANSACTION).toBe(10);
  });
});

describe('FIN-07: reading the tag ids of a transaction', () => {
  it('reads a JSON array of ids', () => {
    expect(parseTagIds('["a","b"]')).toEqual(['a', 'b']);
  });

  it('gives no tags for anything that is not an array of text, instead of breaking the screen', () => {
    expect(parseTagIds('')).toEqual([]);
    expect(parseTagIds('not json')).toEqual([]);
    expect(parseTagIds('{"a":1}')).toEqual([]);
    expect(parseTagIds('["a",1,null]')).toEqual(['a']);
  });
});

describe('FIN-07: tags shown on a transaction', () => {
  const trip = tag({ id: 'trip', name: 'Viagem', name_key: 'viagem' });
  const works = tag({ id: 'works', name: 'Reforma', name_key: 'reforma' });

  it('keeps the order of the transaction', () => {
    expect(visibleTags(['works', 'trip'], [trip, works]).map((each) => each.id)).toEqual([
      'works',
      'trip',
    ]);
  });

  it('ignores archived, deleted and unknown ids (docs/04 › tag limits)', () => {
    const archived = tag({ id: 'old', archived_at: '2026-12-01T10:00:00.000Z' });
    const deleted = tag({ id: 'gone', deleted_at: '2026-12-01T10:00:00.000Z' });
    expect(visibleTags(['old', 'gone', 'missing', 'trip'], [archived, deleted, trip])).toEqual([
      trip,
    ]);
  });
});

describe('FIN-07: tag suggestions while typing', () => {
  const trip = tag({ id: 'trip', name: 'Viagem', name_key: 'viagem' });
  const travelBag = tag({ id: 'bag', name: 'Mala de viagem', name_key: 'mala de viagem' });
  const works = tag({ id: 'works', name: 'Reforma', name_key: 'reforma' });
  const old = tag({
    id: 'old',
    name: 'Viagem antiga',
    name_key: 'viagem antiga',
    archived_at: 'x',
  });
  const all = [works, travelBag, old, trip];
  const ids = (found: readonly Tag[]) => found.map((each) => each.id);

  it('puts the tags that start with the text before the ones that only contain it', () => {
    expect(ids(suggestTags(all, 'via', []))).toEqual(['trip', 'bag']);
  });

  it('matches without caring for case or accents', () => {
    expect(ids(suggestTags(all, 'VIÁ', []))).toEqual(['trip', 'bag']);
  });

  it('leaves out archived tags and the ones already chosen', () => {
    expect(ids(suggestTags(all, 'viagem', ['trip']))).toEqual(['bag']);
  });

  it('offers the first tags by name when nothing is typed, up to the limit', () => {
    expect(ids(suggestTags(all, '', []))).toEqual(['bag', 'works', 'trip']);
    expect(ids(suggestTags(all, '', [], 2))).toEqual(['bag', 'works']);
  });
});

describe('FIN-07: adding a typed tag to the ones chosen', () => {
  it('adds the cleaned name at the end', () => {
    expect(addTagName(['Viagem'], '  Casa   nova ')).toEqual({
      ok: true,
      names: ['Viagem', 'Casa nova'],
    });
  });

  it('changes nothing for a blank text', () => {
    expect(addTagName(['Viagem'], '   ')).toEqual({ ok: true, names: ['Viagem'] });
  });

  it('does not repeat a tag that only differs by case or accents', () => {
    expect(addTagName(['Férias'], 'FERIAS')).toEqual({ ok: true, names: ['Férias'] });
  });

  it('accepts a name of 30 characters and refuses one of 31', () => {
    expect(addTagName([], 'x'.repeat(30))).toEqual({ ok: true, names: ['x'.repeat(30)] });
    expect(addTagName([], 'x'.repeat(31))).toEqual({ ok: false, reason: 'too_long' });
  });

  it('accepts the tenth tag and refuses the eleventh', () => {
    const nine = Array.from({ length: 9 }, (_, index) => `etiqueta ${index}`);
    const ten = [...nine, 'etiqueta 9'];

    expect(addTagName(nine, 'etiqueta 9')).toEqual({ ok: true, names: ten });
    expect(addTagName(ten, 'etiqueta 10')).toEqual({ ok: false, reason: 'too_many' });
    expect(addTagName(ten, 'ETIQUETA 9')).toEqual({ ok: true, names: ten });
  });

  it('refuses a name that has nothing left once accents are removed, which has no key', () => {
    expect(addTagName([], '\u0301')).toEqual({ ok: false, reason: 'invalid' });
  });

  it('SEG-02: refuses control characters', () => {
    expect(addTagName([], 'a\u0000b')).toEqual({ ok: false, reason: 'invalid' });
  });
});
