import { MEMBER_COLORS } from './member-colors';
import { cleanName, normalizeName } from './names';
import { uuidV5 } from './uuid';

/** Longest tag name accepted: short enough for a chip on a 360 px screen (FIN-07, SEG-02). */
export const MAX_TAG_NAME_LENGTH = 30;
/** Most tags one transaction may carry (FIN-07, SEG-02). */
export const MAX_TAGS_PER_TRANSACTION = 10;
/** Most tags offered while typing (FIN-07). */
export const TAG_SUGGESTION_LIMIT = 6;

/** The columns of a tag the screens read (docs/04 › tags). */
export interface Tag {
  id: string;
  name: string;
  name_key: string;
  color: (typeof MEMBER_COLORS)[number];
  archived_at: string | null;
  deleted_at?: string | null;
}

/** What two tag names are compared by: no case, no accents, no extra spaces (FIN-07). */
export function tagKey(name: string): string {
  return normalizeName(name);
}

/** Fixed namespace of the tag ids; changing it would duplicate every tag. */
const TAG_NAMESPACE = '5e3c9a1b-7d24-4f80-a6c1-0b8e2d9f4a73';

/** The id of a tag: the same on every device, so two phones that create "viagem" offline make one record. */
export function tagId(householdId: string, key: string): string {
  return uuidV5(TAG_NAMESPACE, `${householdId}:${key}`);
}

/** The color of a new tag, taken from its key so every device picks the same one. */
export function tagColor(key: string): (typeof MEMBER_COLORS)[number] {
  let sum = 0;
  for (const character of key) sum += character.codePointAt(0) ?? 0;
  return MEMBER_COLORS[sum % MEMBER_COLORS.length] as (typeof MEMBER_COLORS)[number];
}

/** The ids stored in a transaction's `tag_ids`; anything that is not a JSON array of text gives none. */
export function parseTagIds(stored: string): string[] {
  try {
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** Whether a tag is still offered: neither archived nor deleted. */
function isActive(tag: Tag): boolean {
  return tag.archived_at === null && (tag.deleted_at ?? null) === null;
}

/** The tags to show on a transaction, in its order; archived, deleted and unknown ids are ignored (docs/04). */
export function visibleTags(tagIds: readonly string[], tags: readonly Tag[]): Tag[] {
  const byId = new Map(tags.filter(isActive).map((tag) => [tag.id, tag]));
  return tagIds.flatMap((id) => byId.get(id) ?? []);
}

/** By name as a person would order it. */
function byName(a: Tag, b: Tag): number {
  return a.name_key.localeCompare(b.name_key, 'pt-BR');
}

/**
 * The existing tags to offer for what is typed: the ones starting with it first, then the ones that only contain it,
 * each group by name; archived tags and the ones already chosen are left out (FIN-07).
 */
export function suggestTags(
  tags: readonly Tag[],
  typed: string,
  chosenIds: readonly string[],
  limit: number = TAG_SUGGESTION_LIMIT,
): Tag[] {
  const wanted = tagKey(typed);
  const offered = tags.filter((tag) => isActive(tag) && !chosenIds.includes(tag.id));
  const starting = offered.filter((tag) => tag.name_key.startsWith(wanted)).sort(byName);
  const containing = offered
    .filter((tag) => !tag.name_key.startsWith(wanted) && tag.name_key.includes(wanted))
    .sort(byName);
  return [...starting, ...containing].slice(0, limit);
}

/** Why a typed tag was not added. */
export type TagRefusal = 'too_long' | 'too_many' | 'invalid';

/** The tag names after a typed one is added, or why it could not be. */
export type AddedTag = { ok: true; names: string[] } | { ok: false; reason: TagRefusal };

const CONTROL_CHARACTERS = /\p{Cc}/u;

/**
 * Adds what was typed to the chosen tag names (FIN-07, SEG-02). A blank text and a tag already chosen (same key) change
 * nothing; a name over {@link MAX_TAG_NAME_LENGTH}, with control characters, or an eleventh tag is refused.
 */
export function addTagName(names: readonly string[], typed: string): AddedTag {
  const name = cleanName(typed);
  if (name === '') return { ok: true, names: [...names] };
  if (CONTROL_CHARACTERS.test(name)) return { ok: false, reason: 'invalid' };
  if (name.length > MAX_TAG_NAME_LENGTH) return { ok: false, reason: 'too_long' };
  const key = tagKey(name);
  if (key === '') return { ok: false, reason: 'invalid' };
  if (names.some((each) => tagKey(each) === key)) return { ok: true, names: [...names] };
  if (names.length >= MAX_TAGS_PER_TRANSACTION) return { ok: false, reason: 'too_many' };
  return { ok: true, names: [...names, name] };
}
