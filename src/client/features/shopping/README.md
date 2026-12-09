# src/client/features/shopping

Compras (fase 2b, COMP-01..11). Requisitos em `docs/02-requisitos.md`; regras puras em `src/shared/shopping.ts`.
- `ShoppingPage.tsx`: as listas (Mercado e Farmácia primeiro), criar, renomear e excluir as próprias.
- `ShoppingListPage.tsx`: itens, formulário com sugestões, frequentes, aviso de repetido, limpar comprados, editar, excluir com desfazer e puxar para atualizar.
- `shopping-data.ts`: todas as gravações locais (sobre `lib/db/outbox.ts`); a tela nunca fala com a rede, só com o Dexie.
- `FixedListsKeeper.tsx`: cria as listas fixas quando um sync termina (`ensureFixedLists`).
- `components/` e `hooks/`: peças pequenas (linha do item, formulário, aviso, toque de desfazer, gestos).
- `shopping-test-kit.tsx`: ajudantes dos testes de tela.
