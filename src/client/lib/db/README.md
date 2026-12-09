# src/client/lib/db

IndexedDB (Dexie): uma tabela por tabela sincronizável, `outbox`, `unsent` ("Não enviadas") e `meta`. As versões só adicionam.
- `outbox.ts`: gravar e excluir localmente com a mutação na mesma transação; desfazer dentro da janela.
- `device-owner.ts`: um membro por aparelho; logout e login de outro membro nunca descartam pendências (AUTH-03).
