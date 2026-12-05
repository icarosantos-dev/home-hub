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
| PATCH | `/api/me` | `display_name`, `color`, `theme` |
| POST | `/api/me/password` | `{ current, next }` |

Não há rota de cadastro nem de convite. Contas são criadas fora da API, pelo script do dono (ver `07-autenticacao-e-seguranca.md`).
Enquanto `must_change_password = 1`, a sessão só pode chamar `/api/me`, `/api/me/password` e `/api/auth/logout`.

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
- Paginação por **janela de `server_seq`**: o servidor lê o contador atual (`current`), define `until = min(since + SYNC_PAGE_SIZE, current)` (`SYNC_PAGE_SIZE = 500`) e busca, em cada tabela, `server_seq > since AND server_seq <= until` (inclui `deleted_at` preenchido). Como o número é único no lar inteiro, uma página nunca passa de 500 linhas e nenhuma linha é pulada.
- Resposta: `cursor = until`, `hasMore = until < current`. O cliente repete até `hasMore = false`.
- `since` ausente = carga inicial (`since = 0`). Nunca usar a hora como cursor (ver `04-modelo-de-dados.md`).
- Custo: 1 leitura do contador + 1 consulta por tabela (11 consultas), usando o índice `(household_id, server_seq)`.

**POST `/api/sync`**
```json
{ "mutations": [
  { "id": "<uuid da mutação>", "table": "transactions", "op": "upsert",
    "record": { "id": "...", "client_updated_at": "...", "...": "campos que o aparelho conhece" } },
  { "id": "...", "table": "shopping_items", "op": "delete", "recordId": "..." }
] }
```
Resposta: `{ "results": [ { "id": "...", "status": "applied" | "ignored" | "rejected", "error"?: {...}, "current"?: { ...registro no servidor } | null } ], "cursor": 18350 }`
- `ignored`: registro já excluído, ou o servidor já tem uma edição mais recente (`client_updated_at`). `rejected`: falhou na validação ou cita um id de outro lar. Em `ignored` e `rejected` vem `current` (a versão do servidor, ou `null`), que o cliente grava por cima da local. A mutação rejeitada sai da fila de envio mas vai para a lista "Não enviadas" em Configurações (nunca é apagada em silêncio): cada item mostra o que foi tentado e o motivo, e só sai da lista quando o usuário o dispensa, com confirmação. Enquanto a lista não estiver vazia, logout e login de outro usuário ficam bloqueados (AUTH-03). Relógio adiantado nunca causa `rejected` (ver `04-modelo-de-dados.md`). A mensagem de erro nunca repete dados do registro (ver `10-convencoes.md` › Dados sensíveis).
- Regras de gravação (vale a edição mais recente, só campos enviados, exclusão definitiva, época do banco) em `04-modelo-de-dados.md`.
- Servidor define `household_id`, `server_seq`, `updated_at`, `updated_by`; ignora esses campos vindos do cliente.
- Lote executado com `db.batch()` (transação implícita do D1).
- **Máximo de 10 mutações por requisição.** O plano gratuito permite 50 consultas ao D1 por requisição. Orçamento por lote: 1 leitura por tabela citada para validar ids referenciados (`IN`; um id que não está no banco mas é criado por uma mutação anterior do mesmo lote conta como válido), por mutação 1 `UPDATE sync_counter` + 1 upsert condicional (a regra "vale a mais recente" fica no SQL, sem leitura prévia), e depois do lote 1 leitura por tabela para buscar `current` das mutações `ignored`/`rejected` (`IN`): 10 mutações ≈ 30 consultas, com folga. O cliente divide a `outbox` em lotes.
- **Lote que falha no banco não trava a fila:** como o `db.batch()` é atômico, um único comando com erro (constraint, caso que o Zod não pegou) desfaz o lote inteiro. Nesse caso o servidor não responde 500: refaz as mutações **uma a uma**, cada uma no seu próprio `db.batch()` (contador + upsert), e marca como `rejected` (código `WRITE_FAILED`, sem detalhes do SQL) só a que falhar sozinha; as demais seguem `applied`/`ignored`. O orçamento continua abaixo de 50 consultas (10 × 2 + leituras), mas o contador de consultas dos testes deve cobrir esse caminho.
  - Teste obrigatório: lote de 10 mutações com uma que viola uma constraint no meio → 9 resultados normais e 1 `rejected`, resposta 200.
- Teste obrigatório: um contador envolve o binding do D1 nos testes de API e falha se qualquer rota passar de 40 consultas numa requisição.

## Operação
| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/health` | smoke test pós-deploy; não lê dados |

## Sem rotas REST por recurso
Todas as leituras e escritas de dados passam por `/api/sync`. Não existem rotas `GET/POST /api/transactions` e afins: um segundo caminho de escrita duplicaria validação e regras. Se um dia um caso concreto precisar de resposta imediata do servidor, ele entra por ADR.
