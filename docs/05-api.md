# 05 — API

Base: `/api`. JSON. Mesma origem do app. Autenticação por cookie `__Host-session` (HttpOnly).
Erros: `{ "error": { "code": "VALIDATION_ERROR", "message": "...", "details"?: ... } }` com status HTTP adequado.
Schemas de entrada/saída: `src/shared/schemas/*` (Zod).
Toda requisição envia `X-Client-Schema`; versão incompatível recebe **426 `CLIENT_OUTDATED`** (ver `06-pwa-offline.md`). Sessão inválida recebe **401** e o cliente preserva os dados locais. Erros nunca trazem stack trace, SQL ou dados pessoais.

## Auth
| Método | Rota | Descrição |
|---|---|---|
| POST | `/api/auth/login` | `{ email, password }` → cria sessão, define cookie |
| POST | `/api/auth/logout` | encerra a sessão |
| GET | `/api/me` | usuário atual, household e membros (id, e-mail, nome, cor, tema; usados também pelo backup JSON) |
| PATCH | `/api/me` | `{ displayName?, color?, theme?: { themeId } }`: ao menos um campo, nada além disso (corpo estrito: sem ids, sem campos de senha). Só altera o membro da sessão. `displayName` com 1 a 60 caracteres, sem caracteres de controle; `color` uma das 8 cores fixas; `themeId` um dos temas publicados. Responde como `GET /api/me`. Cor já usada por outro membro do lar: `409 COLOR_TAKEN` (a checagem e a escrita são um único comando SQL) |
| POST | `/api/me/password` | `{ current, next }`. Senha atual errada: `403 WRONG_PASSWORD`. Depois de 10 erros por membro na mesma hora: `429 TOO_MANY_ATTEMPTS` (mesmo com a senha certa), sem afetar o login. Sucesso apaga a contagem |

Não há rota de cadastro nem de convite. Contas são criadas fora da API, pelo script do dono (ver `07-autenticacao-e-seguranca.md`).
Enquanto `must_change_password = 1`, a sessão só pode chamar `GET /api/me`, `POST /api/me/password` e `POST /api/auth/logout` (o `PATCH /api/me` espera a troca da senha).

## Sync (contrato central, usado por todos os módulos)
**GET `/api/sync?since=<server_seq>`**
```json
{
  "cursor": 18342, "epoch": "<uuid>",
  "changes": {
    "accounts": [ ... ], "categories": [ ... ], "tags": [ ... ],
    "transactions": [ ... ],
    "credit_cards": [ ... ], "recurring_rules": [ ... ],
    "shopping_lists": [ ... ], "shopping_items": [ ... ],
    "chores": [ ... ], "chore_completions": [ ... ]
  },
  "hasMore": false
}
```
- `changes` traz **só as tabelas que já existem no banco**; as das fases futuras entram com a migration da fase delas, e o cliente ignora chaves ausentes (hoje: `shopping_lists`, `shopping_items`, `accounts`, `categories`, `credit_cards`, `tags` e `transactions`).
- Paginação **por linhas**, não por faixa de números: o contador cresce a cada escrita (edições e mutações `ignored` também gastam número), então uma janela fixa de `server_seq` ficaria cada vez mais vazia com os anos e a carga inicial levaria centenas de requisições (esbarrando na regra de rate limiting do WAF).
  1. Num único `db.batch()` (mesma transação, leitura consistente): o contador atual (`current`) e, em cada tabela, `server_seq > since ORDER BY server_seq LIMIT SYNC_PAGE_SIZE` (`SYNC_PAGE_SIZE = 200` por tabela; inclui `deleted_at` preenchido).
  2. Se nenhuma tabela veio cheia: `cursor = current`, `hasMore = false`.
  3. Se alguma veio cheia: `until` = o menor "último `server_seq`" entre as tabelas cheias; as linhas com `server_seq > until` de todas as tabelas são descartadas desta página; `cursor = until`, `hasMore = true`. Como o número é único no lar inteiro, nenhuma linha é pulada.
  - Teste obrigatório: com buracos grandes na numeração (muitas edições e `ignored`), a carga inicial de N linhas leva no máximo ⌈N / 200⌉ + 1 páginas; com uma tabela cheia e outras não, nenhuma linha é pulada nem repetida.
- O cliente repete até `hasMore = false`.
- `since` ausente = carga inicial (`since = 0`). Nunca usar a hora como cursor (ver `04-modelo-de-dados.md`).
- `since` **maior que** `current` (banco restaurado sem época nova, por exemplo) → **409 `RESYNC_REQUIRED`**; o cliente trata como época trocada (ver `04-modelo-de-dados.md` › Época do banco).
- Custo: 1 `db.batch()` com 11 comandos (contador + 1 por tabela), usando o índice `(household_id, server_seq)`. Pior caso: 2.000 linhas por página; o tempo de CPU dessa página (limite de 10 ms no plano gratuito) é medido na fase 2a, e `SYNC_PAGE_SIZE` desce se precisar.

**POST `/api/sync`**
```json
{ "mutations": [
  { "id": "<uuid da mutação>", "table": "transactions", "op": "upsert",
    "record": { "id": "...", "client_updated_at": "...", "...": "campos que o aparelho conhece" } },
  { "id": "...", "table": "shopping_items", "op": "delete", "recordId": "..." }
] }
```
Resposta: `{ "results": [ { "id": "...", "status": "applied" | "ignored" | "rejected", "error"?: {...}, "current"?: { ...registro no servidor } | null } ], "epoch": "<uuid>" }`
- A resposta do POST **não tem cursor**: o cursor só avança pelo GET. Usar um número do POST como cursor pularia para sempre as mudanças do outro membro gravadas antes dele.
- `ignored`: registro já excluído, o servidor já tem uma edição mais recente (`client_updated_at`), o registro cita um pai já excluído (lista, afazer...; ver `04-modelo-de-dados.md` › Referências), ou é um `upsert` sobre um ajuste de saldo existente ou que transformaria outro lançamento em ajuste (FIN-08: ajuste não se edita). `rejected`: falhou na validação ou cita um id de outro lar. Em `ignored` e `rejected` vem `current` (a versão do servidor, ou `null`), que o cliente grava por cima da local. A mutação rejeitada sai da fila de envio mas vai para a lista "Não enviadas" em Configurações (nunca é apagada em silêncio): cada item mostra o que foi tentado e o motivo, e só sai da lista quando o usuário o dispensa, com confirmação. Enquanto a lista não estiver vazia, logout e login de outro usuário ficam bloqueados (AUTH-03). Relógio adiantado nunca causa `rejected` (ver `04-modelo-de-dados.md`). A mensagem de erro nunca repete dados do registro (ver `10-convencoes.md` › Dados sensíveis).
- Regras de gravação (vale a edição mais recente, só campos enviados, exclusão definitiva, época do banco) em `04-modelo-de-dados.md`.
- **Implementação (fase 2a):** `src/worker/services/sync/` (`read-changes.ts`, `apply-mutations.ts`, SQL fixo por tabela em `tables.ts`). Códigos de `rejected`: `VALIDATION_ERROR`, `REFERENCE_NOT_FOUND` (lista de outro lar ou inexistente, membro de outro lar) e `WRITE_FAILED`. Lista **fixa** não é renomeada nem excluída: a mutação volta `ignored` com `current` (não `rejected`, para não encher a lista "Não enviadas" por um caso que o app já impede). O tipo (`kind`), a lista de um item e o criador nunca mudam depois de criados. Excluir uma lista própria exclui também seus itens, cada um com o seu `server_seq`.
- **Lançamentos (FIN-02..05):** `transactions` aceita `upsert` e `delete` (de verdade, com `deleted_at`). Um `upsert` que aponta para conta, cartão, categoria ou membro de outro lar, ou para categoria de outro tipo, volta `rejected` com `REFERENCE_NOT_FOUND` e `current: null`; ver `04-modelo-de-dados.md`.
- **Ajustes (FIN-08):** são `transactions` com `kind = 'adjustment'`, `amount_cents` 0 e `reported_balance_cents` preenchido; qualquer outra combinação das duas colunas volta `rejected` com `VALIDATION_ERROR`.
- **Contas, categorias, cartões e etiquetas (FIN-01, FIN-06, FIN-07, FIN-11):** `accounts`, `categories`, `credit_cards` e `tags` aceitam `upsert`; um `delete` volta `ignored` com `current`, porque se arquivam. Um cartão cuja conta de pagamento não é do lar volta `rejected` com `REFERENCE_NOT_FOUND`; uma compra ou pagamento que cita cartão de outro lar também, e um lançamento que cita uma etiqueta (`tag_ids`) de outro lar ou inexistente.
- **Afazeres (AF-01..04):** `chores` aceita `upsert` e `delete` (exclusão lógica, sem levar as conclusões junto). `chore_completions` aceita `upsert`; um `delete` volta `ignored` com `current`, porque conclusão se desfaz com `undone_at`. A conclusão de um afazer excluído volta `ignored`; a que cita afazer ou membro de outro lar (ou inexistente) volta `rejected` com `REFERENCE_NOT_FOUND`.
- **Tabela nova num aparelho que já sincronizou:** o cliente guarda as tabelas que o cursor cobre (`cursorTables`); ao aparecer `credit_cards` (ou `tags`) ele a baixa desde o início.
- Servidor define `household_id`, `server_seq`, `updated_at`, `updated_by`; ignora esses campos vindos do cliente.
- Lote executado com `db.batch()` (transação implícita do D1).
- **Máximo de 10 mutações por requisição.** O plano gratuito permite 50 consultas ao D1 por requisição, e **cada `db.batch()` conta como uma consulta** (os comandos dentro dele não contam um a um; ver a página de limites do D1). Orçamento por lote: 1 consulta de sessão, 1 leitura por tabela citada para validar ids referenciados (`IN`, trazendo `deleted_at`; um id que não está no banco mas é criado por uma mutação anterior do mesmo lote conta como válido), 1 `db.batch()` com, por mutação, 1 `UPDATE sync_counter` + 1 upsert condicional (a regra "vale a mais recente" fica no SQL, sem leitura prévia), e depois 1 leitura por tabela para buscar `current` das mutações `ignored`/`rejected` (`IN`): ≈ 10 consultas. O limite de 10 mutações vem do corpo de 64 KB e da latência, não do limite de consultas. O cliente divide a `outbox` em lotes.
- **Lote que falha no banco não trava a fila:** como o `db.batch()` é atômico, um único comando com erro (constraint, caso que o Zod não pegou) desfaz o lote inteiro. Nesse caso o servidor não responde 500: refaz as mutações **uma a uma**, cada uma no seu próprio `db.batch()` (contador + upsert), e marca como `rejected` (código `WRITE_FAILED`, sem detalhes do SQL) só a que falhar sozinha; as demais seguem `applied`/`ignored`. Pior caso ≈ 20 consultas (o lote que falhou + 10 lotes de uma mutação + leituras); o contador de consultas dos testes cobre esse caminho.
  - Teste obrigatório: lote de 10 mutações com uma que viola uma constraint no meio → 9 resultados normais e 1 `rejected`, resposta 200.
- Teste obrigatório: um contador envolve o binding do D1 nos testes de API (cada `prepare().run/all/first` e cada `db.batch()` contam 1) e falha se qualquer rota passar de 40 consultas numa requisição.

## Operação
| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/health` | smoke test pós-deploy; não lê dados |

## Sem rotas REST por recurso
Todas as leituras e escritas de dados passam por `/api/sync`. Não existem rotas `GET/POST /api/transactions` e afins: um segundo caminho de escrita duplicaria validação e regras. Se um dia um caso concreto precisar de resposta imediata do servidor, ele entra por ADR.
