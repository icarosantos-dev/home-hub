# src/client/features/chores

Afazeres (AF-01..04). `ChoresPage.tsx` é a tela; `components/` tem a linha e o formulário; `chores-data.ts` escreve no banco local (criar, editar, excluir, marcar como feito e desfazer); `useChores.ts` lê a lista.

As regras (ordem da lista, próxima data, id da conclusão) são funções puras em `src/shared/chores.ts` e `src/shared/recurrence.ts`. O modelo está em `docs/04-modelo-de-dados.md` › Afazeres.
