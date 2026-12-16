# src/client/features/chores

Afazeres (AF-01..06). `ChoresPage.tsx` é a lista e `DonePage.tsx` a tela "Feitos"; `components/` tem a linha, o formulário e o número da aba; `chores-data.ts` escreve no banco local (criar, editar, excluir, marcar como feito e desfazer); `useChores.ts` lê a lista, o histórico e quantos estão atrasados ou são para hoje.

As regras (ordem da lista, próxima data, id da conclusão, histórico, contagem dos avisos) são funções puras em `src/shared/chores.ts` e `src/shared/recurrence.ts`. O modelo está em `docs/04-modelo-de-dados.md` › Afazeres.
