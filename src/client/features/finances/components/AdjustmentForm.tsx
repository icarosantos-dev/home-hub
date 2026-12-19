import { useState, type FormEvent } from 'react';
import { z } from 'zod';
import type { Account } from '../../../../shared/accounts';
import { accountBalanceCents, effectiveAdjustments } from '../../../../shared/balances';
import { formatCents } from '../../../../shared/money';
import type { Transaction } from '../../../../shared/transactions';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { ptBR } from '../../../i18n/pt-BR';
import {
  readAdjustmentForm,
  readReportedCents,
  type AdjustmentFields,
} from './read-adjustment-form';

interface AdjustmentFormProps {
  account: Account;
  transactions: readonly Transaction[];
  /** Today in the household's time zone: the date offered and the latest one accepted. */
  today: string;
  timeZone: string;
  onSubmit: (reportedCents: number, date: string) => void;
  onCancel: () => void;
}

const FIELD_CLASS = 'bg-bg border-line min-h-12 w-full rounded-control border px-4';
const LABEL_CLASS = 'flex flex-col gap-1 text-sm font-semibold';

/** Bottom sheet to tell the app what the bank shows for an account, with the difference as it is typed (FIN-08). */
export function AdjustmentForm({
  account,
  transactions,
  today,
  timeZone,
  onSubmit,
  onCancel,
}: AdjustmentFormProps) {
  const copy = ptBR.adjustments;
  const [fields, setFields] = useState<AdjustmentFields>({
    balance: '',
    negative: false,
    date: today,
  });
  const [problem, setProblem] = useState<string | null>(null);
  // While the date is being retyped there is no day to show a balance for.
  const inApp = z.iso.date().safeParse(fields.date).success
    ? accountBalanceCents(account, transactions, fields.date, timeZone)
    : null;
  const reported = readReportedCents(fields);

  /** Keeps changed fields. */
  function change(changed: Partial<AdjustmentFields>) {
    setFields((current) => ({ ...current, ...changed }));
  }

  /** Saves when every field is valid, else says what is wrong. */
  function submit(event: FormEvent) {
    event.preventDefault();
    const reading = readAdjustmentForm(
      fields,
      account.opening_date,
      today,
      effectiveAdjustments([account], transactions, today)[0]?.date,
    );
    if (reading.ok) onSubmit(reading.reportedCents, fields.date);
    else setProblem(reading.message);
  }

  return (
    <BottomSheet title={copy.title} onSubmit={submit}>
      <p className="text-muted text-sm">
        {account.name}
        {inApp !== null && (
          <>
            {' '}
            · {copy.inApp}: <span className="font-bold tabular-nums">{formatCents(inApp)}</span>
          </>
        )}
      </p>
      <label className={LABEL_CLASS}>
        {copy.balance}
        <input
          className={`${FIELD_CLASS} text-xl font-bold tabular-nums`}
          inputMode="decimal"
          autoComplete="off"
          autoFocus
          placeholder="0,00"
          value={fields.balance}
          onChange={(event) => change({ balance: event.target.value })}
        />
      </label>
      <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
        <input
          type="checkbox"
          className="size-6"
          checked={fields.negative}
          onChange={(event) => change({ negative: event.target.checked })}
        />
        {copy.negative}
      </label>
      <label className={LABEL_CLASS}>
        {copy.date}
        <input
          type="date"
          className={FIELD_CLASS}
          max={today}
          value={fields.date}
          onChange={(event) => change({ date: event.target.value })}
        />
      </label>
      {reported !== null && inApp !== null && (
        <p data-testid="adjustment-difference" className="text-sm font-semibold">
          {copy.difference}: <span className="tabular-nums">{formatCents(reported - inApp)}</span>
        </p>
      )}
      <p className="text-muted text-sm">{copy.hint}</p>
      {problem !== null && (
        <p role="alert" className="text-attention text-sm font-semibold">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          className="bg-accent text-on-accent min-h-12 rounded-control px-6 font-bold"
        >
          {copy.save}
        </button>
        <button type="button" className="text-accent min-h-12 px-4 font-bold" onClick={onCancel}>
          {copy.cancel}
        </button>
      </div>
    </BottomSheet>
  );
}
