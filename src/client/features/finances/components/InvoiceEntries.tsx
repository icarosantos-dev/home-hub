import { formatCalendarDate } from '../../../../shared/date';
import type { Transaction } from '../../../../shared/transactions';
import { ptBR } from '../../../i18n/pt-BR';
import type { EditorData } from '../hooks/useTransactionEditor';
import { TransactionList } from './TransactionList';

interface InvoiceEntriesProps {
  /** The purchases and payments of the invoice, most recent first. */
  entries: readonly Transaction[];
  data: EditorData;
  onEdit: (transaction: Transaction) => void;
}

/** What is on an invoice, under the day it happened; a tap opens the same form as on the statement (FIN-13). */
export function InvoiceEntries({ entries, data, onEdit }: InvoiceEntriesProps) {
  if (entries.length === 0) return <p className="text-muted">{ptBR.invoices.empty}</p>;
  const days = [...new Set(entries.map((each) => each.date))];
  return (
    <ol aria-label={ptBR.invoices.entries} className="flex flex-col gap-5">
      {days.map((day) => (
        <li key={day} className="flex flex-col gap-2">
          <h4 className="text-muted text-sm font-semibold tabular-nums">
            {formatCalendarDate(day)}
          </h4>
          <TransactionList
            label={formatCalendarDate(day)}
            transactions={entries.filter((each) => each.date === day)}
            accounts={data.accounts}
            cards={data.cards}
            categories={data.categories}
            tags={data.tags}
            differenceOf={() => null}
            onEdit={onEdit}
          />
        </li>
      ))}
    </ol>
  );
}
