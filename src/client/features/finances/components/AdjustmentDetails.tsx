import { formatCalendarDate } from '../../../../shared/date';
import { formatCents } from '../../../../shared/money';
import type { Transaction } from '../../../../shared/transactions';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { ptBR } from '../../../i18n/pt-BR';

interface AdjustmentDetailsProps {
  adjustment: Transaction;
  accountName: string;
  /** How far it moved the balance; null when its account is not on this device. */
  differenceCents: number | null;
  onDelete: () => void;
  onClose: () => void;
}

/** Bottom sheet with what an adjustment says and the way to delete it; it is never edited (FIN-08). */
export function AdjustmentDetails({
  adjustment,
  accountName,
  differenceCents,
  onDelete,
  onClose,
}: AdjustmentDetailsProps) {
  const copy = ptBR.adjustments;
  const rows = [
    [copy.account, accountName],
    [copy.date, formatCalendarDate(adjustment.date)],
    [copy.reported, formatCents(adjustment.reported_balance_cents ?? 0)],
    ...(differenceCents === null ? [] : [[copy.difference, formatCents(differenceCents)]]),
  ];
  return (
    <BottomSheet title={copy.detailsTitle} onSubmit={(event) => event.preventDefault()}>
      <dl className="flex flex-col gap-2">
        {rows.map(([term, value]) => (
          <div key={term} className="flex justify-between gap-3">
            <dt className="text-muted">{term}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-muted text-sm">{copy.notEditable}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="text-accent min-h-12 px-4 font-bold" onClick={onClose}>
          {copy.close}
        </button>
        <button
          type="button"
          className="text-attention ml-auto min-h-12 px-4 font-bold"
          onClick={onDelete}
        >
          {copy.delete}
        </button>
      </div>
    </BottomSheet>
  );
}
