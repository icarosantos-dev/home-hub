# src/client/features/finances

Feature finances: components/, hooks/, pages/ e acesso ao banco local. Requisitos em docs/02-requisitos.md.

- Contas (FIN-01): `FinancesPage.tsx`, gravações locais em `accounts-data.ts`, regras puras em `src/shared/accounts.ts`.
- Lançamentos (FIN-02..05): `components/TransactionsSection.tsx` (lista recente, botão +, desfazer), `TransactionForm.tsx`, gravações em `transactions-data.ts`; saldo e ordem em `src/shared/balances.ts` e `src/shared/transactions.ts`. O extrato com filtros é o FIN-09.
- Categorias (FIN-06): `CategoriesPage.tsx`, `categories-data.ts` e as padrão criadas por `DefaultCategoriesKeeper.tsx`.
