import {
  IN_ONE_PAYMENT,
  MAX_INSTALLMENTS,
  MIN_INSTALLMENTS,
} from '../../../../shared/installments';
import { formatCents, parseCents } from '../../../../shared/money';
import { ptBR } from '../../../i18n/pt-BR';
import type { InstallmentScope } from '../transactions-data';

const copy = ptBR.installments;
const COUNTS = [
  IN_ONE_PAYMENT,
  ...Array.from(
    { length: MAX_INSTALLMENTS - MIN_INSTALLMENTS + 1 },
    (_, index) => MIN_INSTALLMENTS + index,
  ),
];

/** How the typed total splits in `count` parts, in words; null while there is nothing sensible to show. */
function previewOf(amount: string, count: number): string | null {
  const total = parseCents(amount);
  if (count === IN_ONE_PAYMENT || total === null || total < count) return null;
  const rest = Math.floor(total / count);
  return copy.preview(formatCents(total - rest * (count - 1)), formatCents(rest), count);
}

interface InstallmentCountFieldProps {
  count: number;
  /** The total as typed, to preview what each installment will be. */
  amount: string;
  onChange: (count: number) => void;
}

/** In how many parts a new card purchase is split, with what each part will be (FIN-14). */
export function InstallmentCountField({ count, amount, onChange }: InstallmentCountFieldProps) {
  const preview = previewOf(amount, count);
  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {copy.field}
        <select
          className="bg-bg border-line min-h-12 w-full rounded-control border px-4"
          value={count}
          onChange={(event) => onChange(Number(event.target.value))}
        >
          {COUNTS.map((each) => (
            <option key={each} value={each}>
              {each === IN_ONE_PAYMENT ? copy.inFull : copy.times(each)}
            </option>
          ))}
        </select>
      </label>
      {preview !== null && <p className="text-muted text-sm tabular-nums">{preview}</p>}
    </div>
  );
}

const SCOPES: readonly { value: InstallmentScope; text: string }[] = [
  { value: 'this', text: copy.onlyThis },
  { value: 'following', text: copy.thisAndFollowing },
];

interface InstallmentScopeFieldProps {
  scope: InstallmentScope;
  onChange: (scope: InstallmentScope) => void;
}

/** Whether saving or deleting reaches only this installment or also the later ones (FIN-14). */
export function InstallmentScopeField({ scope, onChange }: InstallmentScopeFieldProps) {
  return (
    <fieldset className="flex flex-col">
      <legend className="text-sm font-semibold">{copy.scope}</legend>
      {SCOPES.map((option) => (
        <label key={option.value} className="flex min-h-11 items-center gap-3">
          <input
            type="radio"
            name="installment-scope"
            className="accent-accent size-5"
            checked={option.value === scope}
            onChange={() => onChange(option.value)}
          />
          {option.text}
        </label>
      ))}
      {scope === 'following' && <p className="text-muted text-sm">{copy.lockedHint}</p>}
    </fieldset>
  );
}
