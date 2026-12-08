import { ptBR } from '../../i18n/pt-BR';

/** Placeholder body of a module whose phase has not arrived yet. */
export function EmptyModule({ title }: { title: string }) {
  return (
    <section className="bg-surface shadow-card rounded-card p-6">
      <h2 className="font-heading mb-2 text-2xl font-semibold">{title}</h2>
      <p className="text-muted">{ptBR.common.comingSoon}</p>
    </section>
  );
}
