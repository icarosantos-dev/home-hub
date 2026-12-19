import { useLiveQuery } from 'dexie-react-hooks';
import { useId } from 'react';
import { activeAccounts } from '../../../../shared/accounts';
import { monthForecast, type MonthForecast } from '../../../../shared/forecast';
import { formatCents } from '../../../../shared/money';
import type { Transaction } from '../../../../shared/transactions';
import { useFirstSyncDone } from '../../../hooks/useFirstSyncDone';
import { useToday } from '../../../hooks/useToday';
import { ptBR } from '../../../i18n/pt-BR';
import { db } from '../../../lib/db/database';
import { useAccounts } from '../hooks/useAccounts';
import { useBillsDownloaded } from '../hooks/useBills';
import { useRules } from '../hooks/useRules';

/** A change to the balance with its direction in front: "+ R$ 10,00" or "− R$ 10,00". */
function signed(cents: number): string {
  return `${cents < 0 ? '−' : '+'} ${formatCents(Math.abs(cents))}`;
}

/** The forecast of the current month, or null while this device cannot tell it: still reading, still downloading, or with no account in use. */
function useForecast(timeZone: string): MonthForecast | null {
  const accounts = useAccounts();
  const rules = useRules();
  // Planned transactions included, unlike `useTransactions`: they are most of what a forecast is about.
  const transactions = useLiveQuery(
    async () => (await db.transactions.toArray()) as unknown as Transaction[],
    [],
  );
  const today = useToday(timeZone);
  const synced = useFirstSyncDone();
  const billsDownloaded = useBillsDownloaded();
  if (!synced || !billsDownloaded) return null;
  if (accounts === undefined || rules === undefined || transactions === undefined) return null;
  if (activeAccounts(accounts).length === 0) return null;
  return monthForecast({ accounts, transactions, rules, today, timeZone });
}

/** The total on the highlight card: glowing when positive; when negative, on a light chip in the attention color, readable on any gradient. */
function totalClass(totalCents: number): string {
  return totalCents < 0 ? 'bg-surface text-attention rounded-control px-3 py-0.5' : 'text-glow';
}

/** One part of the forecast: what it is on the left, how much on the right. */
function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="font-semibold">{label}</dt>
      <dd className="shrink-0 font-bold tabular-nums">{value}</dd>
    </div>
  );
}

/** How much should be left when the month ends, with the parts it is made of, on Finanças and on Início (FIN-10, FIN-20). */
export function ForecastCard({ timeZone }: { timeZone: string }) {
  const copy = ptBR.forecast;
  const headingId = useId();
  const forecast = useForecast(timeZone);
  if (forecast === null) return null;
  const changes = [
    { label: copy.scheduled, cents: forecast.scheduledCents },
    { label: copy.income, cents: forecast.incomeCents },
    { label: copy.bills, cents: -forecast.billsCents },
    { label: copy.invoices, cents: -forecast.invoicesCents },
  ].filter((change) => change.cents !== 0);
  return (
    <section
      aria-labelledby={headingId}
      className="bg-balance text-on-balance shadow-card rounded-card flex flex-col gap-3 p-5"
    >
      <h3 id={headingId} className="font-heading text-lg font-semibold">
        {copy.title}
      </h3>
      <dl className="flex flex-col gap-2">
        <Line label={copy.balance} value={formatCents(forecast.balanceCents)} />
        {changes.map((change) => (
          <Line key={change.label} label={change.label} value={signed(change.cents)} />
        ))}
        <div className="flex items-baseline justify-between gap-3 border-t border-current/20 pt-2">
          <dt className="font-semibold">{copy.total}</dt>
          <dd
            className={`font-heading text-2xl font-semibold tabular-nums ${totalClass(forecast.totalCents)}`}
          >
            {formatCents(forecast.totalCents)}
          </dd>
        </div>
      </dl>
    </section>
  );
}
