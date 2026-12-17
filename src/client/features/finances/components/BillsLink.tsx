import { useId } from 'react';
import { Link } from 'react-router';
import { ptBR } from '../../../i18n/pt-BR';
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
      className="bg-surface shadow-card rounded-card flex min-h-16 flex-col justify-center px-5 py-3"
    >
      <span className="font-heading text-lg font-semibold">{copy.title}</span>
      {known && (
        <span
          id={summaryId}
          className={`text-sm ${overdue > 0 ? 'text-attention font-semibold' : 'text-muted'}`}
        >
          {copy.attention(overdue, dueSoon)}
        </span>
      )}
    </Link>
  );
}
