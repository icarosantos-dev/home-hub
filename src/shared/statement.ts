import { normalizeName } from './names';
import { parseTagIds } from './tags';
import {
  isCardPurchase,
  transactionsNewestFirst,
  type Transaction,
  type TransactionKind,
} from './transactions';

/** What the statement is narrowed by (FIN-09); an empty string means "any". */
export interface StatementFilters {
  accountId: string;
  cardId: string;
  categoryId: string;
  tagId: string;
  memberId: string;
  kind: TransactionKind | '';
  search: string;
}

/** The statement showing everything in its month. */
export const NO_FILTERS: StatementFilters = {
  accountId: '',
  cardId: '',
  categoryId: '',
  tagId: '',
  memberId: '',
  kind: '',
  search: '',
};

/** One day of the statement with its transactions, the one made last first. */
export interface StatementDay {
  date: string;
  transactions: Transaction[];
}

/** The calendar month (`YYYY-MM`) of a `YYYY-MM-DD` date. */
export function monthOf(date: string): string {
  return date.slice(0, 'YYYY-MM'.length);
}

/** How many of the filters in the panel are on; the search has its own field and does not count. */
export function activeFilterCount(filters: StatementFilters): number {
  const { accountId, cardId, categoryId, tagId, memberId, kind } = filters;
  return [accountId, cardId, categoryId, tagId, memberId, kind].filter((each) => each !== '')
    .length;
}

/**
 * Whether a transaction moved money in or out of an account. A card purchase stores an account only because the column
 * is required (docs/04), so it belongs to none.
 */
function involvesAccount(transaction: Transaction, accountId: string): boolean {
  if (isCardPurchase(transaction)) return false;
  return transaction.account_id === accountId || transaction.to_account_id === accountId;
}

/** Whether a transaction passes every filter that is on, whatever its month. */
export function passesFilters(transaction: Transaction, filters: StatementFilters): boolean {
  const { accountId, cardId, categoryId, tagId, memberId, kind } = filters;
  const search = normalizeName(filters.search);
  return (
    (accountId === '' || involvesAccount(transaction, accountId)) &&
    (cardId === '' || transaction.card_id === cardId) &&
    (categoryId === '' || transaction.category_id === categoryId) &&
    (tagId === '' || parseTagIds(transaction.tag_ids ?? '[]').includes(tagId)) &&
    (memberId === '' || transaction.member_id === memberId) &&
    (kind === '' || transaction.kind === kind) &&
    (search === '' || normalizeName(transaction.description ?? '').includes(search))
  );
}

/**
 * The statement of a month (FIN-09): the transactions dated in it that pass the filters, grouped by day, the latest
 * first. A card purchase is in the month it was made, whatever its invoice (FIN-12).
 */
export function statementDays(
  transactions: readonly Transaction[],
  month: string,
  filters: StatementFilters,
): StatementDay[] {
  const days: StatementDay[] = [];
  for (const transaction of transactionsNewestFirst(transactions)) {
    if (monthOf(transaction.date) !== month || !passesFilters(transaction, filters)) continue;
    const last = days.at(-1);
    if (last?.date === transaction.date) last.transactions.push(transaction);
    else days.push({ date: transaction.date, transactions: [transaction] });
  }
  return days;
}

/** A record a filter can point at. */
interface Filterable {
  id: string;
  deleted_at?: string | null;
}

/**
 * The filters without the ones that point at a record that is gone: it has no option left in the panel, so it would
 * hide rows while the panel says "all".
 */
export function usableFilters(
  filters: StatementFilters,
  records: {
    accounts: readonly Filterable[];
    cards: readonly Filterable[];
    categories: readonly Filterable[];
    tags: readonly Filterable[];
  },
): StatementFilters {
  /** The id if a record that still exists has it, else "any". */
  const kept = (id: string, among: readonly Filterable[]) =>
    among.some((each) => each.id === id && (each.deleted_at ?? null) === null) ? id : '';
  return {
    ...filters,
    accountId: kept(filters.accountId, records.accounts),
    cardId: kept(filters.cardId, records.cards),
    categoryId: kept(filters.categoryId, records.categories),
    tagId: kept(filters.tagId, records.tags),
  };
}
