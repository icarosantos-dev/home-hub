import { useId } from 'react';
import { Link } from 'react-router';
import { ptBR } from '../../../i18n/pt-BR';
import { Icon } from '../../../theme/Icon';
import { useBillAttention, useBillsDownloaded } from '../hooks/useBills';

/** The way to Contas a pagar, saying how many bills are overdue or due soon (FIN-10, FIN-21). */
export function BillsLink({ timeZone }: { timeZone: string }) {
  const copy = ptBR.payables;
  const summaryId = useId();
  const attention = useBillAttention(timeZone);
  const downloaded = useBillsDownloaded();
  const overdue = attention?.overdue ?? 0;
  const dueSoon = attention?.dueSoon ?? 0;
  const known = attention !== undefined && (downloaded || overdue + dueSoon > 0);
  return (
    <Link
      to="/financas/a-pagar"
      aria-label={copy.title}
      aria-describedby={known ? summaryId : undefined}
      className="bg-surface shadow-card rounded-card flex min-h-16 items-center gap-3 px-4 py-3"
    >
      <span className="bg-icon-bg text-accent flex size-10 shrink-0 items-center justify-center rounded-pill">
        <Icon name="bills" className="size-5" />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="font-heading text-lg font-semibold">{copy.title}</span>
        {known && (
          <span
            id={summaryId}
            className={`text-sm ${overdue > 0 ? 'text-attention font-semibold' : 'text-muted'}`}
          >
            {copy.attention(overdue, dueSoon)}
          </span>
        )}
      </span>
    </Link>
  );
}
