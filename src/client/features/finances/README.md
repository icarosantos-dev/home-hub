# src/client/features/finances

Feature finances: components/, hooks/, pages/ e acesso ao banco local. Requisitos em docs/02-requisitos.md.

- Contas (FIN-01): `FinancesPage.tsx`, gravações locais em `accounts-data.ts`, regras puras em `src/shared/accounts.ts`.
- Lançamentos (FIN-02..05): `components/TransactionsSection.tsx` (lista recente, botão +, desfazer), `TransactionForm.tsx`, gravações em `transactions-data.ts`; saldo e ordem em `src/shared/balances.ts` e `src/shared/transactions.ts`. O extrato com filtros é o FIN-09.
- Cartões (FIN-11, FIN-15): `components/CardsSection.tsx` (lista, "Pagar fatura", arquivados), `CardForm.tsx`, `InvoicePaymentForm.tsx` e gravações em `cards-data.ts`. A compra no cartão usa o campo "Pago com" do `TransactionForm.tsx`, com o campo "Fatura"; as regras puras ficam em `src/shared/invoice.ts`, `card-invoices.ts` e `cards.ts`.
- Categorias (FIN-06): `CategoriesPage.tsx`, `categories-data.ts` e as padrão criadas por `DefaultCategoriesKeeper.tsx`.
- Etiquetas (FIN-07): `components/TagsField.tsx` (campo, chips e sugestões no formulário), `TagChip.tsx` (chip da lista), `hooks/useTags.ts`; a etiqueta nova é gravada por `transactions-data.ts` na mesma transação local do lançamento, antes dele na `outbox`. Regras puras em `src/shared/tags.ts`.
- Ajuste de saldo (FIN-08): `components/AdjustmentForm.tsx` (aberto pelo botão de cada conta) e `AdjustmentDetails.tsx` (ver e excluir); é um lançamento `adjustment`, e a regra de saldo e da diferença está em `src/shared/balances.ts`.
