import { useId, useState } from 'react';
import type { Account } from '../../../../shared/accounts';
import type { Card } from '../../../../shared/cards';
import type { Category, CategoryKind } from '../../../../shared/categories';
import { shiftMonth } from '../../../../shared/invoice';
import { MAX_DESCRIPTION_LENGTH } from '../../../../shared/schemas/sync';
import { activeFilterCount, NO_FILTERS, type StatementFilters } from '../../../../shared/statement';
import type { Tag } from '../../../../shared/tags';
import { STORED_TRANSACTION_KINDS } from '../../../../shared/transactions';
import type { MemberView } from '../../../../shared/types/me';
import { ptBR } from '../../../i18n/pt-BR';

const FIELD_CLASS = 'bg-surface border-line min-h-12 w-full rounded-control border px-4';
const LABEL_CLASS = 'flex flex-col gap-1 text-sm font-semibold';
const ARROW_CLASS = 'flex size-12 items-center justify-center text-2xl font-bold text-accent';

interface Option {
  value: string;
  text: string;
}

/**
 * One choice per record that still exists, by name. Records put away stay in, because an old month can have
 * transactions that use them (FIN-09).
 */
function optionsOf(
  records: readonly { id: string; name: string; deleted_at?: string | null }[],
): Option[] {
  return records
    .filter((each) => (each.deleted_at ?? null) === null)
    .map((each) => ({ value: each.id, text: each.name }))
    .sort((a, b) => a.text.localeCompare(b.text, 'pt-BR'));
}

interface FilterSelectProps {
  label: string;
  /** What the option that filters nothing says. */
  any: string;
  value: string;
  options?: readonly Option[];
  /** Options under a heading, for names that only make sense with it (an "Outros" of each kind). */
  groups?: readonly { label: string; options: readonly Option[] }[];
  onChange: (value: string) => void;
}

/** A labelled select whose first option turns the filter off. */
function FilterSelect({
  label,
  any,
  value,
  options = [],
  groups = [],
  onChange,
}: FilterSelectProps) {
  /** One option element. */
  const render = (option: Option) => (
    <option key={option.value} value={option.value}>
      {option.text}
    </option>
  );
  return (
    <label className={LABEL_CLASS}>
      {label}
      <select
        className={FIELD_CLASS}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{any}</option>
        {options.map(render)}
        {groups.map((group) => (
          <optgroup key={group.label} label={group.label}>
            {group.options.map(render)}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

interface StatementControlsProps {
  month: string;
  currentMonth: string;
  onMonth: (month: string) => void;
  filters: StatementFilters;
  onFilters: (filters: StatementFilters) => void;
  accounts: readonly Account[];
  cards: readonly Card[];
  categories: readonly Category[];
  tags: readonly Tag[];
  members: readonly MemberView[];
}

/** The month being read, with the way to the others, the search and the panel of filters (FIN-09). */
export function StatementControls(props: StatementControlsProps) {
  const copy = ptBR.statement;
  const { month, currentMonth, onMonth, filters, onFilters } = props;
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const count = activeFilterCount(filters);

  /** Changes some of the filters and keeps the others. */
  function change(changed: Partial<StatementFilters>) {
    onFilters({ ...filters, ...changed });
  }

  /** The categories of one kind, under the name of the kind. */
  function categoryGroup(kind: CategoryKind) {
    return {
      label: ptBR.transactions.kinds[kind],
      options: optionsOf(props.categories.filter((each) => each.kind === kind)),
    };
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <button
          type="button"
          className={ARROW_CLASS}
          aria-label={copy.previousMonth}
          onClick={() => onMonth(shiftMonth(month, -1))}
        >
          <span aria-hidden="true">‹</span>
        </button>
        <span className="font-semibold" aria-live="polite">
          {copy.monthLabel(month)}
        </span>
        <button
          type="button"
          className={ARROW_CLASS}
          aria-label={copy.nextMonth}
          onClick={() => onMonth(shiftMonth(month, 1))}
        >
          <span aria-hidden="true">›</span>
        </button>
      </div>
      {month !== currentMonth && (
        <button
          type="button"
          className="text-accent min-h-12 self-center font-bold"
          onClick={() => onMonth(currentMonth)}
        >
          {copy.currentMonth}
        </button>
      )}
      <label className={LABEL_CLASS}>
        {copy.search}
        <input
          type="search"
          className={FIELD_CLASS}
          maxLength={MAX_DESCRIPTION_LENGTH}
          value={filters.search}
          onChange={(event) => change({ search: event.target.value })}
        />
      </label>
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          className="text-accent min-h-12 font-bold"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(!open)}
        >
          {copy.filters(count)}
        </button>
        {count > 0 && (
          <button
            type="button"
            className="text-accent min-h-12 font-bold"
            onClick={() => onFilters({ ...NO_FILTERS, search: filters.search })}
          >
            {copy.clear}
          </button>
        )}
      </div>
      {open && (
        <div id={panelId} className="flex flex-col gap-3">
          <FilterSelect
            label={copy.account}
            any={copy.anyAccount}
            value={filters.accountId}
            options={optionsOf(props.accounts)}
            onChange={(accountId) => change({ accountId })}
          />
          <FilterSelect
            label={copy.card}
            any={copy.anyCard}
            value={filters.cardId}
            options={optionsOf(props.cards)}
            onChange={(cardId) => change({ cardId })}
          />
          <FilterSelect
            label={copy.category}
            any={copy.anyCategory}
            value={filters.categoryId}
            groups={[categoryGroup('expense'), categoryGroup('income')]}
            onChange={(categoryId) => change({ categoryId })}
          />
          <FilterSelect
            label={copy.tag}
            any={copy.anyTag}
            value={filters.tagId}
            options={optionsOf(props.tags)}
            onChange={(tagId) => change({ tagId })}
          />
          <FilterSelect
            label={copy.member}
            any={copy.anyMember}
            value={filters.memberId}
            options={props.members.map((each) => ({ value: each.id, text: each.displayName }))}
            onChange={(memberId) => change({ memberId })}
          />
          <FilterSelect
            label={copy.kind}
            any={copy.anyKind}
            value={filters.kind}
            options={STORED_TRANSACTION_KINDS.map((kind) => ({
              value: kind,
              text: ptBR.transactions.kinds[kind],
            }))}
            onChange={(kind) => change({ kind: kind as StatementFilters['kind'] })}
          />
        </div>
      )}
    </div>
  );
}
