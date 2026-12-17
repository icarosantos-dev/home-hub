# 04 — Modelo de dados (D1 / SQLite)

## Regras comuns
Toda tabela **sincronizável** tem:
| Coluna | Tipo | Nota |
|---|---|---|
| `id` | TEXT PK | UUID v7 gerado no cliente (permite criar offline) |
| `household_id` | TEXT NOT NULL | sempre definido pelo servidor a partir da sessão |
| `created_by` | TEXT NOT NULL | user id |
| `created_at` | TEXT | ISO UTC, hora do aparelho em que o registro nasceu; nunca muda |
| `updated_at` | TEXT NOT NULL | ISO UTC, definido pelo **servidor** ao gravar (só para exibição) |
| `server_seq` | INTEGER NOT NULL | número sequencial do servidor, **cursor do sync** (ver abaixo) |
| `updated_by` | TEXT | user id |
| `client_updated_at` | TEXT NOT NULL | ISO UTC, momento em que a pessoa editou no aparelho; decide qual edição vale (ver abaixo) |
| `deleted_at` | TEXT NULL | soft delete (necessário para propagar exclusões no sync) |

Índice obrigatório: `(household_id, server_seq)`.

### Cursor do sync: `server_seq`, nunca a hora
A hora de gravação não serve como cursor: duas gravações quase simultâneas podem ser lidas fora de ordem e uma alteração seria pulada para sempre. Por isso:
- Tabela **sync_counter** (`household_id` PK, `value` INTEGER, `epoch` TEXT). Dentro de um `db.batch()` (transação única do D1, escritas serializadas) as consultas são preparadas antes, então o resultado de uma (`RETURNING`) **não** pode alimentar a seguinte. Por isso, para cada mutação o lote tem duas consultas: `UPDATE sync_counter SET value = value + 1 WHERE household_id = ?` e o upsert com `server_seq = (SELECT value FROM sync_counter WHERE household_id = ?)`. Mutação ignorada deixa um número sem uso; buracos são inofensivos, porque o cliente pede sempre `server_seq > cursor`.
- `GET /api/sync?since=<seq>` devolve registros paginados por linhas, em ordem de `server_seq` (ver `05-api.md`); como o número é único no lar inteiro, a página nunca pula linhas, mesmo com 10 tabelas.
- O cursor do cliente só avança pelo `cursor` do GET, nunca por outro número (a resposta do POST não traz cursor).
- Teste obrigatório: gravações concorrentes nunca produzem `server_seq` repetido nem buracos que o cliente pule.

### Regras de gravação do sync (sem tabela extra)
- **Vale a edição mais recente feita pela pessoa**, por registro: o servidor só aplica um upsert se `client_updated_at` da mutação for maior que o do registro gravado; senão responde `ignored`. A regra fica **no próprio SQL**, sem leitura prévia (evita corrida entre ler e gravar e economiza consultas):
  `INSERT ... ON CONFLICT(id) DO UPDATE SET ... WHERE <tabela>.household_id = :household AND <tabela>.deleted_at IS NULL AND excluded.client_updated_at > <tabela>.client_updated_at`. O número de linhas alteradas (`meta.changes`) diz se foi `applied` ou `ignored`. O filtro por `household_id` impede que um `id` de outro lar seja sobrescrito.
  Isso cobre, com uma coluna só, dois casos que "vale a última que chegou" quebraria: um celular que passou horas offline e envia uma edição velha, e um reenvio atrasado (resposta perdida na rede) de algo que o outro membro já alterou depois.
- **Referências do mesmo lar:** ids citados no registro (`account_id`, `to_account_id`, `card_id`, `category_id`, `list_id`, `chore_id`, `recurring_rule_id`, `tag_ids`) precisam existir no mesmo household **ou ser criados por uma mutação anterior do mesmo lote**; senão a mutação é `rejected`. Teste obrigatório.
  - **Pai já excluído** (ex.: A apaga uma lista enquanto B adiciona itens nela offline; A exclui um afazer enquanto B o marca como feito): a mutação é `ignored`, não `rejected`, com `current` (ou `null`). A exclusão vence, como em "exclusão é definitiva", e nada vai para "Não enviadas" (que bloquearia o logout por um caso normal). A leitura de validação já traz `deleted_at`, sem consulta extra. Teste obrigatório para lista de compras e afazer.
  - Pai **arquivado** (conta, cartão, categoria, etiqueta) continua válido: arquivar não apaga.
  - A `outbox` envia as mutações na ordem em que foram criadas, então o pai (lista, categoria, etiqueta) sempre vai antes do filho, no mesmo lote ou num lote anterior.
  - Teste obrigatório: criar offline a lista fixa e 3 itens nela (ou uma categoria e uma despesa nela) e enviar tudo num lote só: todas as mutações `applied`.
- **A regra vale para o registro inteiro, não por campo:** o aparelho envia o registro como o conhece. Se dois membros editarem campos diferentes do mesmo registro offline (A muda o valor, B muda a categoria), a edição mais recente grava o registro inteiro e a mudança da outra se perde, sem aviso. Aceito: com 2 pessoas é raro. Se incomodar, a solução é conflito por campo (ADR novo).
- **Idempotente:** reenviar a mesma mutação tem o mesmo `client_updated_at`, então é ignorada na segunda vez.
- **Só os campos enviados são gravados.** O upsert envia o registro como o aparelho conhece, e o servidor atualiza apenas as colunas presentes no payload. Assim, um app com versão um pouco antiga (que não conhece uma coluna nova) não apaga o valor que a versão nova gravou.
- **Exclusão também filtra o lar no SQL:** `UPDATE <tabela> SET deleted_at = ?, server_seq = (...) WHERE id = ? AND household_id = :household AND deleted_at IS NULL`. Teste obrigatório: excluir um id de outro lar não altera nada.
- **Exclusão é definitiva:** upsert para registro já excluído é ignorado. Por isso o "desfazer" nunca depende de reverter uma exclusão no servidor: a `outbox` **segura exclusões até acabar a janela de desfazer** (`UNDO_WINDOW_MS`), e o desfazer só cancela a mutação local. Ações que se desfazem e refazem com o mesmo id (conclusão de afazer) usam um campo de estado (`undone_at`), não exclusão.
- **Relógio do aparelho:** o cliente sempre usa `client_updated_at = max(agora, client_updated_at atual do registro + 1 ms)`, então editar algo que o aparelho já viu sempre vence, mesmo com o relógio um pouco atrasado. O servidor **nunca rejeita** por causa do relógio: valor no futuro é limitado à hora do servidor (`min(client_updated_at, agora)`) e gravado. Rejeitar tiraria a mutação da fila e perderia dados (regra 8 do `CLAUDE.md`).
  - **Limite aceito:** com o relógio do aparelho adiantado, o `min(client_updated_at, agora)` troca o valor pela hora do servidor, que muda a cada tentativa. Se a resposta de uma mutação se perder e o aparelho reenviar, o reenvio ainda é aplicado (mesmo conteúdo) e, se o outro membro editou o mesmo registro nesse intervalo, a edição reenviada o sobrescreve. Raro (exige relógio adiantado, resposta perdida e edição simultânea do mesmo registro) e sem perda de dados da fila; revisitar se o uso real mostrar o caso.
- **Sem divergência silenciosa:** para `ignored` e `rejected`, a resposta do POST traz a versão atual do registro no servidor (ou `null`, se ele não existir), e o cliente grava essa versão por cima da local. Assim o aparelho nunca fica mostrando uma edição que o servidor não aceitou. Teste obrigatório.
- **Pendência local vence o que vem do servidor:** ao aplicar `current` ou as mudanças do GET, o cliente **pula** os registros que ainda têm mutação na `outbox` (edição feita durante o sync, exclusão retida na janela do "desfazer"). A versão local continua na tela até a mutação ser respondida; aí vale a resposta. Sem isso, o item excluído reapareceria durante os 5 s do "desfazer" e uma edição feita com o sync em andamento voltaria atrás. Ver `06-pwa-offline.md`.

### Época do banco (restaurações)
- `sync_counter` tem também `epoch` (UUID). Toda resposta de `/api/sync` (GET e POST) devolve o `epoch`, e o cliente o guarda junto com o cursor.
- Restaurar o banco (Time Travel ou arquivo JSON) volta o contador para trás; sem isso, os aparelhos pulariam as alterações novas e manteriam dados que o servidor não tem mais. Por isso **toda restauração gera um `epoch` novo** (passo do runbook).
- Cliente que recebe `epoch` diferente: envia a `outbox`, apaga os dados locais sincronizados e baixa tudo de novo (`since` vazio).
- Toda restauração deixa `sync_counter.value` **≥ maior `server_seq`** das tabelas restauradas (o `restore-from-json` mantém os `server_seq` do arquivo e grava o contador com o máximo deles). Senão, linhas com número maior que o contador nunca entrariam numa página do GET.
- Rede de segurança: GET com `since` maior que o contador responde 409 `RESYNC_REQUIRED`, e o cliente age como se a época tivesse mudado. Cobre o intervalo entre o restore e o `new-epoch` e um restore em que o passo da época foi esquecido. Teste obrigatório.
Valores monetários: `INTEGER` em centavos. Datas de calendário: `TEXT 'YYYY-MM-DD'`.

## Núcleo (fase 1b)
**households** — `id`, `name`, `currency` (`'BRL'`), `timezone` (IANA, definido ao criar o lar via script), `created_at`.

**users** — `id`, `household_id`, `email` (UNIQUE, minúsculo), `display_name`, `password_hash`, `password_salt`, `password_iterations`, `color` (cor de identificação), `theme` (JSON: `{ themeId }`; `mode` entra com o modo complementar), `must_change_password` (0/1), `disabled_at`, `created_at`, `updated_at`.

**sessions** — `id` (SHA-256 do token; o token em si só existe no cookie), `user_id`, `expires_at`, `created_at`, `last_seen_at` (atualizado só ao renovar a sessão, ver `07-autenticacao-e-seguranca.md`), `user_agent`. Sessões expiradas do usuário são apagadas a cada login (sem Cron).

**login_attempts** — `key` (hash do e-mail de uma conta existente), `count`, `window_start` (rate limit por conta; o limite por IP fica na regra do WAF em `/api/*`; ver `07-autenticacao-e-seguranca.md`). Janelas vencidas são apagadas no próprio login.

Não existe tabela de convites: contas só nascem pelo script do dono.

## Finanças
Fases indicadas por tabela/coluna. Colunas de fases futuras só entram na migration da fase correspondente.

**accounts** (fase 3) — comuns + `name`, `type` (`checking|savings|wallet|other`), `opening_balance_cents` (INTEGER, pode ser negativo), `opening_date`, `color`, `sort_order`, `archived_at`.
- **Arquivar, nunca excluir:** o servidor responde `ignored` (com `current`) a um `delete` de conta.
- `color` é nula ou uma das 8 cores de `src/shared/member-colors.ts`, e `sort_order` vai de 0 a 10.000. A tela da FIN-01 ainda não edita nenhuma das duas (grava nula e 0; a ordem é por posição e depois nome).
- `opening_balance_cents` vai de −R$ 10 milhões a +R$ 10 milhões (`MAX_AMOUNT_CENTS`, SEG-02).

**categories** (fase 3) — comuns + `name`, `kind` (`'expense'|'income'`), `icon`, `color`, `sort_order`, `archived_at`. Sem subcategorias.
Seed: despesas — Mercado, Moradia, Contas da casa, Transporte, Saúde, Lazer, Restaurantes, Compras, Educação, Pets, Assinaturas, Outros; receitas — Salário, Extra, Rendimentos, Outros.
- **Padrões criadas pelo cliente**, como as listas fixas: id determinístico (UUID v5 de `household_id + kind + chave`, em `src/shared/categories.ts`; a chave não muda quando o membro renomeia), `client_updated_at` fixo antigo e só depois de um download que já trouxe a tabela `categories`. Assim os dois celulares não duplicam, uma edição ou arquivamento de um membro nunca é desfeito, e um servidor ainda sem a tabela não as recebe. "Outros" tem `sort_order` máximo (fica no fim); as demais, 0, em ordem de nome.
- **Arquivar, nunca excluir**, mesmo sem lançamentos: com a categoria excluída, uma despesa feita offline nela voltaria `ignored` e se perderia sem aviso. O servidor responde `ignored` a um `delete`.
- `kind` nunca muda depois de criada (o upsert não o atualiza). `icon` é uma das chaves de `CATEGORY_ICONS`; `color`, uma das 8 de `member-colors.ts` (as padrões repetem cores).

**tags** (fase 3) — comuns + `name`, `name_key` (normalizado como em `shopping_items`: minúsculas, sem acentos e espaços extras), `color`, `archived_at`.
- **Id determinístico:** UUID v5 de `household_id + name_key`. Se os dois membros criarem "viagem" offline, é o mesmo registro e a segunda gravação é `ignored`. Por isso **não há restrição UNIQUE de nome no banco**: com ela, a segunda criação falharia (`WRITE_FAILED`) e levaria junto, como referência inexistente, os lançamentos que citam a etiqueta.
- A chave (`name_key`) não muda depois de criada, porque o id depende dela. Mudar para outra grafia da mesma chave (maiúscula, acento) é a mesma etiqueta e o servidor atualiza o `name`; **mudar o nome de verdade é mover para outra etiqueta**: o app cria a etiqueta do novo nome (ou reaproveita a que já existe, ou a desarquiva), troca o id antigo pelo novo em todo lançamento e em toda recorrente que o cita (sem repetir um id que já estava lá) e arquiva a antiga. Se o novo nome já era de outra etiqueta, as duas viram uma, o que não se desfaz. Tudo numa transação local, com a etiqueta saindo antes do que a cita.
- **Limites (SEG-02):** nome de 1 a 30 caracteres, sem caracteres de controle; `name_key` tem de ser exatamente a chave do nome (`tagKey` em `src/shared/tags.ts`); `color` é uma das 8 de `member-colors.ts`, escolhida pela chave para os aparelhos concordarem. Um lançamento leva no máximo 10 etiquetas.
- **Referências conferidas no SQL (SEG-06):** o upsert de lançamento só grava se **todo** id de `tag_ids` for etiqueta do lar (etiqueta arquivada ainda vale; o outro celular pode tê-la arquivado). Um id de outro lar ou inexistente volta `rejected` (`REFERENCE_NOT_FOUND`), sem dizer se existe. Numa edição, o lançamento fica como estava.
- **O que o servidor atualiza num upsert existente:** `color`, `archived_at` e `name`, este só se o `name_key` enviado for o que já está gravado (um upsert com outra chave não renomeia nada). `name_key` nunca muda. Um `delete` volta `ignored`.
- **Arquivar, nunca excluir:** como o id é determinístico e a exclusão é definitiva, uma etiqueta excluída nunca mais poderia ser criada com o mesmo nome. Arquivar (`archived_at`) a tira das sugestões; digitar o mesmo nome de novo grava o mesmo id com `archived_at` nulo e `client_updated_at` novo, e ela volta com os vínculos.

**credit_cards** (fase 3, cartão mínimo) — comuns + `name`, `closing_day` (1–31), `due_day` (1–31), `payment_account_id` (conta de origem do pagamento, padrão que pode ser trocada em cada pagamento), `limit_cents` (opcional, só guardado), `color` (nulo por enquanto), `sort_order`, `archived_at`.
- Arquivado, nunca excluído (um `delete` volta `ignored`, como nas contas). Sem dono: os dois membros compartilham os cartões, e cada compra guarda quem comprou em `member_id`.
- O servidor confere no SQL do upsert que `payment_account_id` é conta do lar (arquivada ainda vale).

**transactions** (fase 3, colunas extras nas fases 5–7) — comuns +
| Coluna | Tipo | Fase | Nota |
|---|---|---|---|
| `kind` | TEXT | 3 | `expense`, `income`, `transfer`, `adjustment`, `card_payment` |
| `amount_cents` | INTEGER | 3 | > 0; **0** em `adjustment`, só porque a coluna foi criada `NOT NULL` (nunca é lido; a diferença é calculada, nunca gravada) |
| `reported_balance_cents` | INTEGER NULL | 3 | só em `adjustment`: saldo informado pelo usuário, de −R$ 10 milhões a +R$ 10 milhões (pode ser 0 ou negativo); nulo nos outros tipos |
| `date` | TEXT | 3 | `YYYY-MM-DD`; data da compra/movimento |
| `account_id` | TEXT | 3 | conta de origem (despesa, transferência, pagamento de fatura) ou destino (receita, ajuste). **Na compra no cartão é a conta de pagamento do cartão no momento da compra**, só para a coluna (criada `NOT NULL` na migration 0004) continuar preenchida: a compra **não mexe** nesse saldo |
| `to_account_id` | TEXT NULL | 3 | destino da transferência |
| `card_id` | TEXT NULL | 3 | cartão (despesa no cartão ou destino do pagamento de fatura); sem chave estrangeira, conferido no SQL do upsert |
| `invoice_month` | TEXT NULL | 3 | `YYYY-MM` da fatura (mês de vencimento), calculado na criação e na edição de data ou cartão, salvo se corrigido à mão |
| `invoice_corrected` | INTEGER | 3 | 0 ou 1: 1 quando a pessoa escolheu o mês da fatura à mão; a edição da data mantém o mês enquanto for 1. Opcional no contrato (padrão 0), para o que um app antigo deixou na fila e para backups antigos |
| `installment_group_id` | TEXT NULL | 5 | agrupa as parcelas da mesma compra |
| `installment_number` / `installment_count` | INTEGER NULL | 5 | ex.: 3 / 10 |
| `category_id` | TEXT NULL | 3 | obrigatório para `expense` e `income` |
| `tag_ids` | TEXT | 3 | JSON array de ids de `tags` (agregação por etiqueta é feita no cliente; limitações abaixo). Contrato: até 10 ids distintos, escritos como o app escreve (`JSON.stringify`, sem espaços); `[]` quando não há |
| `member_id` | TEXT | 3 | quem pagou / recebeu |
| `description`, `notes` | TEXT | 3 | opcionais |
| `status` | TEXT | 3 | `confirmed` (padrão) ou `planned` (fase 6) |
| `recurring_rule_id` | TEXT NULL | 6 | origem do previsto (migration 0009); gravado só na criação |
| `confirmed_at` | TEXT NULL | 6 | quando o previsto foi confirmado como pago ou recebido (migration 0010); nulo em todo o resto |
| `reconciled_at`, `reconciled_by` | TEXT NULL | 7 | conferência com o extrato |

Regras de integridade (validadas por Zod e testadas):
- `expense`: `account_id` sempre; `card_id` opcional. Com `card_id`, `invoice_month` é obrigatório e a despesa não altera o saldo de nenhuma conta; sem `card_id`, `invoice_month` é nulo e `invoice_corrected` é 0.
- `income`: `account_id` obrigatório, sem cartão nem mês de fatura.
- `adjustment`: `account_id` e `reported_balance_cents` obrigatórios; `amount_cents` = 0, `tag_ids` = `[]`; sem categoria, conta de destino, cartão ou fatura.
- `transfer`: `account_id` ≠ `to_account_id`, ambos obrigatórios, sem categoria.
- `card_payment`: `account_id` (de onde sai) + `card_id` + `invoice_month`, sem categoria; reduz o saldo da conta e não é despesa.
- **Nesta versão** o contrato do sync aceita `expense`, `income`, `transfer`, `card_payment` e `adjustment` (sem migration: as colunas existem desde a 0004), e `status` `confirmed` ou `planned` (ver **Previstos**); `tag_ids` aceita etiquetas desde a migration 0006 (ver **tags**). `invoice_month` vai de 2000-01 a 2100-12. A coluna `invoice_corrected` e a tabela `credit_cards` vieram na migration 0005, que só adiciona; um backup anterior a ela restaura com `credit_cards` vazia e `invoice_corrected = 0`. `date` vai de 2000-01-01 a 2100-12-31 e `amount_cents` de 1 a `MAX_AMOUNT_CENTS` (0 em `adjustment`).
- **Referências conferidas no próprio SQL do upsert (SEG-06):** `account_id` e `to_account_id` são contas do lar, `card_id` é cartão do lar, `category_id` é categoria do lar **do mesmo `kind` do lançamento** e `member_id` é membro do lar. Uma referência fora disso não grava nada e a resposta é `rejected` (`REFERENCE_NOT_FOUND`) sem `current`, para não revelar o que existe em outro lar. Conta, cartão e categoria **arquivados continuam aceitos**: o outro celular pode tê-las arquivado enquanto este estava offline.
- **Excluir é de verdade** (soft delete, `deleted_at`), com "desfazer" por 5 segundos (a exclusão só sai da `outbox` depois da janela). Uma edição feita offline depois da exclusão volta `ignored` e não ressuscita o lançamento.
- Totais do painel (receitas/despesas) consideram só `income` e `expense` confirmados; `transfer`, `card_payment` e `adjustment` nunca entram neles.

### Saldo de conta e ajustes (`src/shared/balances.ts`)
**Saldo inicial:** é o saldo no **início** do dia `opening_date`. Contam os movimentos confirmados com data de `opening_date` até a data consultada (por padrão, hoje no fuso do lar); os anteriores já estão dentro do saldo inicial, e os de data futura só entram quando a data chega. O formulário não deixa salvar um lançamento com data anterior à abertura da conta (ele não contaria no saldo). Assim, quem cria a conta hoje e gasta hoje vê o saldo cair. Transferência tira da origem e soma no destino; o total das contas ativas não muda. Se o destino (ou a origem) é uma conta arquivada, o dinheiro sai (ou entra) no total, como já acontece com o saldo de qualquer conta arquivada.
Um ajuste é um **ponto de conferência**: "no fim do dia D, o saldo desta conta era X".
- Saldo em qualquer data = `reported_balance_cents` do último ajuste com data ≤ essa data (ou o saldo inicial, se não houver ajuste) + movimentos confirmados com data **posterior** ao ajuste + movimentos **da mesma data** criados (`created_at`) **depois** do ajuste.
- **Exceção, ajuste de um dia que já acabou:** se o ajuste foi criado num dia posterior à sua data (no fuso do lar), o valor informado já contém **todos** os movimentos daquela data, inclusive os digitados depois. Sem isso, um gasto esquecido de ontem, lançado após o ajuste de ontem, seria descontado duas vezes.
- Movimentos com data anterior ao ajuste, ou da mesma data e criados antes dele, já estão "dentro" do valor informado. Isso torna o ajuste correto quando o outro celular sincroniza depois um lançamento antigo (offline) e evita que um gasto de hoje, lançado depois do ajuste de hoje, "suma" do saldo.
- `created_at` é a hora do aparelho em que o registro nasceu (enviada pelo cliente e nunca alterada depois).
- A "diferença do ajuste" exibida na UI = valor informado − saldo calculado sem esse ajuste. É derivada, nunca armazenada.
- Dois ajustes no mesmo dia: vale o de `created_at` mais recente.
- **Risco aceito (relógio):** "criado antes ou depois do ajuste" compara `created_at` de aparelhos diferentes. Se o relógio de um celular estiver alguns minutos atrasado, um gasto lançado logo depois do ajuste do outro membro pode contar como "dentro" do ajuste e não reduzir o saldo. Com Android sincronizando a hora pela rede é raro, e o próximo ajuste corrige. Se incomodar, a solução é ordenar pela chegada ao servidor (ADR novo).
- Empate de `created_at` (mesmo milissegundo) é decidido pelo `id`, para o resultado não depender da ordem de leitura.
- A diferença de um ajuste é medida **até ele** (o que vem antes na ordem data, `created_at`, `id`): o que se gasta depois não a muda.
- **Consequência esperada:** editar o valor de um gasto que já estava dentro de um ajuste não muda o saldo atual (muda a diferença exibida do ajuste). O saldo do banco continua mandando.
- **Um ajuste não é editado**, só excluído e refeito: a edição manteria o `created_at` antigo, e os gastos feitos entre o ajuste e a edição contariam de novo sobre o valor novo. O servidor também recusa (`ignored`, com `current`) um upsert sobre um ajuste, ou que transforme outro lançamento em ajuste. O formulário recusa data futura, data anterior à abertura da conta e data anterior ao ajuste que a conta já usa; e a data de abertura da conta não pode ser mudada para depois do ajuste de que ela parte. O ajuste é visto e excluído no extrato do mês da sua data (FIN-09).
- **App instalado antigo** mostra o saldo sem os ajustes até atualizar, mas não consegue gravar um ajuste errado; por isso o FIN-08 não subiu `CLIENT_SCHEMA_VERSION`.
- Testes obrigatórios para: lançamento atrasado antes do ajuste, depois do ajuste, no mesmo dia criado antes e criado depois do ajuste, ajuste excluído.

Índices extras: `(household_id, date)`, `(household_id, account_id, date)`, `(household_id, card_id, invoice_month)`.

### Etiquetas: limitações aceitas
`tag_ids` como lista dentro do lançamento foi escolhido por simplicidade de sync. Consequências conhecidas e aceitas:
- "Excluir" etiqueta na UI = arquivar (`archived_at`; ver **tags** acima); os lançamentos mantêm o id. A UI e os relatórios ignoram ids de etiquetas arquivadas ou desconhecidas. Criar de novo uma etiqueta com o mesmo nome a desarquiva, e os vínculos voltam.
- Se um membro renomeia uma etiqueta e o outro, sem ter sincronizado, digita o nome antigo, a etiqueta antiga volta e os lançamentos dele continuam nela até alguém renomear de novo. O mesmo vale para quem digita o novo nome antes de sincronizar: nascem duas etiquetas com o mesmo nome, e juntá-las é renomear uma para o nome da outra.
- Se os dois membros editarem as etiquetas **do mesmo lançamento** ao mesmo tempo offline, vale a última edição inteira (sem mesclar). Raro para 2 usuários.
- Se um dia isso incomodar, migrar para tabela de ligação `transaction_tags` (ADR novo).

### Regra da fatura (`src/shared/invoice.ts`, fase 3, com pagamento; parcelas na fase 5)
- Compra com dia **antes** do `closing_day` entra na fatura que fecha naquele mês; no dia do fechamento ou depois, na do mês seguinte.
- `closing_day` maior que o último dia do mês vale como último dia (ex.: 31 em fevereiro).
- Mês da fatura = mês do vencimento: se `due_day` > `closing_day`, vence no mesmo mês do fechamento; senão, no mês seguinte.
- Parcela *i* (começando em 1) vai para `invoice_month` da compra + (*i* − 1) meses, com `date` = data da compra + (*i* − 1) meses (dia ajustado ao fim do mês quando necessário).
- `invoice_month` é calculado quando a compra nasce e recalculado quando a data ou o cartão mudam (função pura `invoiceMonthFor`, chamada pelo formulário). **Correção manual:** o campo "Fatura" permite escolher outro mês, e `invoice_corrected = 1` faz a edição da data manter o mês escolhido; trocar de cartão recalcula e limpa a marca; escolher de novo o mês calculado também limpa. O servidor não recalcula (aceita qualquer mês válido). Mudar o dia de fechamento ou de vencimento do cartão não recalcula lançamentos antigos.
- Total da fatura = soma das despesas com aquele `card_id` + `invoice_month`. Pago = soma dos `card_payment` daquela fatura. Um cartão arquivado continua listado enquanto alguma fatura tiver saldo (total − pago > 0). Status (`invoiceStatus`, na ordem em que se decide): **aberta** se ainda recebe compras, isto é, se o mês dela é o de uma compra feita hoje (`invoiceMonthFor` com a data de hoje no fuso do lar) ou um posterior, mesmo que já tenha pagamento; depois de fechada, **paga** se não falta nada (inclusive paga a mais ou só com pagamento), **paga parcialmente** se algo foi pago e **fechada** se nada foi. Arquivar o cartão não muda o status: a fatura atual dele segue aberta até o fechamento. O cálculo usa os dias **atuais** do cartão, enquanto as compras antigas mantêm o mês com que foram gravadas. A tela do cartão lista a fatura atual e a próxima, mesmo vazias, e todo mês que tenha compra ou pagamento, por mais à frente que esteja.
- Na lista de cartões, **"A pagar"** soma o que falta até a fatura aberta (inclusive uma anterior em atraso) e **"Em parcelas futuras"** o que falta nas faturas depois dela (`owedSplit`, decisão do dono em 2026-12-17).
- **Decidido em 2026-12-11 (R-03):** a compra feita **no dia do fechamento** vai para a fatura **seguinte**, para todos os cartões. Se algum banco real se comportar diferente, a correção manual do campo "Fatura" resolve caso a caso; um campo por cartão só entra se isso virar rotina.
- Estorno não tem tratamento: edita-se o valor da compra.

### Parcelamento (`src/shared/installments.ts`, fase 5, FIN-14)
- **Só compra no cartão**, em 2 a 48 parcelas, escolhidas ao criar o lançamento. O valor digitado é o total; cada parcela é um lançamento `expense` comum, com o mesmo `installment_group_id`. Os centavos que sobram da divisão vão na primeira.
- Os meses de fatura são contados a partir da fatura da primeira parcela (calculada ou escolhida à mão), sem recalcular pela data de cada uma. A parcela cujo mês difere do que a data dela daria (inclusive por dia ajustado ao fim do mês) nasce com `invoice_corrected = 1`.
- `installment_group_id`, `installment_number` e `installment_count` são **gravados só na criação**: o upsert não os altera, para um app anterior à fase 5, que não os envia, poder editar uma parcela sem apagá-los. Por isso "3/10" continua "3/10" mesmo que outras parcelas sejam excluídas, e uma parcela não sai do cartão: o app não oferece conta em "Pago com", e o upsert que tiraria o `card_id` (de um app antigo) é `ignored`.
- **Só esta parcela** edita ou exclui um lançamento. **Esta e as próximas** alcança as parcelas do grupo com número maior que ainda existem: a edição leva só o que foi alterado entre valor (de cada parcela), categoria, pessoa, descrição e etiquetas; data, cartão e fatura só mudam em uma parcela por vez. O "desfazer" da exclusão traz todas de volta.
- **Limites conhecidos:** as parcelas sobem nos lotes normais do sync, então o outro aparelho pode ver parte de uma compra por alguns instantes; e "esta e as próximas" alcança o que este aparelho conhece naquele momento.

### Previstos (fase 6)
**recurring_rules** — comuns + `kind` (`expense|income`), `description`, `amount_cents` (estimado), `category_id`, `account_id` ou `card_id`, `member_id`, `tag_ids`, `frequency` (`monthly|yearly`), `day_of_month`, `month_of_year` (anual), `start_date`, `end_date`, `active`.
- Ocorrências viram `transactions` com `status = 'planned'` e `recurring_rule_id`.
- **Idempotência offline:** o `id` da ocorrência é determinístico (UUID v5 de `rule_id + YYYY-MM`). Se os dois celulares gerarem a mesma ocorrência offline, é o mesmo registro e o sync faz upsert sem duplicar.
- **A geração nunca vence uma edição humana:** a ocorrência gerada sai com `client_updated_at` fixo (`GENERATED_CLIENT_UPDATED_AT = '1970-01-01T00:00:00Z'`). Assim, se um membro já confirmou ou editou a ocorrência, a versão gerada depois pelo outro celular é `ignored`. O gerador também não cria localmente uma ocorrência que já exista no banco local. Teste obrigatório: A confirma, B (offline) gera depois, os dois sincronizam, a confirmação permanece.
- Geração no cliente ao terminar uma sincronização que já incluiu `recurring_rules` e `transactions`. Sem necessidade de Cron Trigger. Regras puras em `src/shared/recurring.ts`; gravações em `src/client/features/finances/recurring-data.ts`.
- **Janela:** uma ocorrência por data da regra entre `start_date` e hoje (no fuso do lar) + 2 meses, sem passar de `end_date`. Um celular que ficou meses fechado gera as que faltaram, porque continuam por pagar. Dia que não existe no mês vira o último dia dele, e os meses seguintes voltam ao dia da regra (31/01 → 28/02 → 31/03).
- **Editar a regra** altera só ocorrências ainda previstas e com data de hoje em diante, na mesma geração: a ocorrência do mês é reescrita com o que a regra diz agora, a menos que alguém a tenha editado depois da última mudança na regra. Se o novo dia já passou neste mês, a data fica como está. Mudanças na regra que não dizem nada de novo sobre os meses (pausar, retomar, trocar a etiqueta) gravam de novo, logo depois, os meses que uma pessoa tinha editado, para eles continuarem mais novos que a regra e não serem desfeitos. Limite aceito: se o outro celular corrigiu o mesmo mês offline e ainda não sincronizou, a cópia regravada pode vencer a correção dele; raro para 2 pessoas, e evitar isso pediria um campo novo só para dizer quando a regra mudou de conteúdo. O mês da fatura só é recalculado se a data ou o cartão mudaram (FIN-13).
- **Confirmado nunca volta a previsto:** o upsert de `transactions` não grava `planned` por cima de `confirmed`, no próprio SQL. Sem isso, um celular que reescreve a ocorrência depois de uma edição da regra desfaria o pagamento confirmado no outro. `recurring_rule_id` é gravado só na criação.
- Só despesa e receita com `recurring_rule_id` podem ser `planned`.
- **Previstos não entram no extrato, nos totais, nos saldos nem nas faturas:** o cliente os tira já na leitura (`useTransactions`).
- **Pausar** (`active = 0`) e **excluir** a regra param a geração e não apagam ocorrências (exclusão é definitiva: apagá-las impediria gerar o mês de novo). Quem listar previstos (FIN-18) esconde os de regra pausada ou excluída e os de data posterior ao `end_date`. O `start_date` não serve de corte: retomar o move, e uma conta atrasada de antes da pausa continua devida (um previsto gerado antes da pausa para um mês pausado reaparece e pode ser pulado). **Retomar** move `start_date` para hoje, para os meses de pausa não aparecerem todos como atrasados; uma regra cujo fim já passou só retoma depois de ganhar outro `end_date`. O formulário não aceita início de mais de 12 meses atrás (erro de digitação no ano criaria centenas de atrasados).
- **App anterior a esta tabela** (`X-Client-Schema` < 2) não recebe lançamentos `planned` no GET: ele os mostraria como gastos reais. Ao atualizar, baixa tudo de novo por causa da tabela nova (ver `06-pwa-offline.md`). `MIN_CLIENT_SCHEMA` não sobe.
- **Contas a pagar (FIN-18, FIN-19):** a lista sai de `payables` em `src/shared/payables.ts` (atrasado: antes de hoje; vencendo: de hoje a hoje + 3 dias; a vencer: depois disso). A previsão (FIN-20) usa a mesma função. Ocorrências de regra em cartão também aparecem: só entram na fatura depois de confirmadas.
- **Confirmar** grava no mesmo registro `status = 'confirmed'`, o que foi pago e `confirmed_at`. É o mesmo id nos dois celulares, então confirmar nos dois sem sinal dá um lançamento só. **A confirmação vale sobre o previsto qualquer que seja o `client_updated_at`** (exceção ao "vence a edição mais recente", no SQL do upsert): o previsto pode ter sido reescrito depois do pagamento por um celular que ainda não o tinha visto. Não há "desfazer" para previsto: engano se corrige editando ou excluindo o lançamento. **Pular o mês** é excluir o previsto.
- **`confirmed_at` ordena o lançamento no dia:** para saber se um movimento veio antes ou depois de um ajuste do mesmo dia, e para ordenar o extrato, vale `confirmed_at` quando existe e `created_at` no resto (`madeAt`). O previsto foi criado semanas antes de ser pago; pelo `created_at`, pagar depois de um ajuste de hoje não baixaria o saldo. Uma edição que não manda a coluna (app antigo) a mantém.
- **Previsão do fim do mês (FIN-20):** `monthForecast` em `src/shared/forecast.ts`, só no app, sem servidor. São cinco parcelas, e a tela mostra as que não são zero:
  1. saldo de hoje das contas ativas (o mesmo da seção de contas);
  2. o que os lançamentos **confirmados com data de amanhã ao fim do mês** farão nesse saldo (sem esta parcela, um pagamento de fatura agendado abateria a fatura sem sair do saldo);
  3. mais as receitas previstas **datadas no mês** (uma receita atrasada de mês anterior não é dada como certa);
  4. menos as despesas previstas pagas por conta até o fim do mês, **com as atrasadas** (as do mês que vem, já geradas, ficam de fora);
  5. menos o que falta nas faturas com vencimento no mês, cartão a cartão e nunca abaixo de zero, contando as ocorrências previstas em cartão daquele mês de fatura (a tela do cartão continua mostrando só as confirmadas). Um pagamento de fatura com data depois do fim do mês não abate. Fatura de mês anterior sem pagamento não entra. Previstos de conta arquivada não entram nas parcelas 3 e 4, porque a conta não está no saldo.
  
  O número só aparece depois do primeiro download completo e com alguma conta ativa.
- **Alertas (FIN-21):** contam as **despesas** previstas atrasadas ou vencendo (`countAttention`); receitas não. Aparecem no número da aba Finanças e no bloco "Contas a pagar" de Finanças e do Início.
- **Limites conhecidos (contas a pagar):** um app ainda não atualizado ordena por `created_at` e pode mostrar outro saldo quando pagamento e ajuste caem no mesmo dia; e pular o mês num celular sem sinal depois de o outro o ter pago apaga o pagamento, porque exclusão vence.
- **Limites conhecidos:** mudar a frequência ou o mês de uma regra anual não remove as ocorrências já geradas nos meses antigos; e um celular offline com a versão antiga da regra pode gerar um mês com o valor antigo, corrigido na geração seguinte se a data ainda não passou.

## Lista de compras (fase 2)
**shopping_lists** — comuns + `name`, `kind` (`fixed` | `custom`), `fixed_key` (`market` | `pharmacy` | NULL).
- As duas listas fixas têm ids determinísticos (UUID v5 de `household_id + fixed_key`), então nunca duplicam. São criadas **pelo cliente**, ao terminar uma sincronização, se ainda não existirem no banco local, com `client_updated_at` fixo antigo (`GENERATED_CLIENT_UPDATED_AT`, igual aos previstos). Se os dois celulares criarem ao mesmo tempo, é o mesmo registro e a segunda gravação é `ignored`. A criação (`ensureFixedLists`) só acontece depois que uma sincronização já trouxe dados (existe a época no `meta`) e roda numa única transação com essa conferência: se um logout limpar o aparelho no mesmo instante, nenhuma lista avulsa sobra para trás. Não há migration de dados nem passo no `create-user` (a migration é pública e não pode conter o id do lar; o SQLite também não calcula UUID v5).
- Servidor rejeita renomear ou excluir lista `fixed`.
- Ordem calculada na UI: fixas (mercado, farmácia) e depois `custom` por nome.

**shopping_items** — comuns + `list_id`, `name`, `name_key` (nome normalizado: minúsculas, sem acentos e espaços extras; usado para repetidos, sugestões e frequentes), `quantity` (REAL NULL), `unit` (TEXT NULL), `note` (TEXT NULL), `checked_at`, `checked_by`, `cleared_at` (preenchido por "limpar comprados").
- Pendente: `checked_at` nulo e `cleared_at` nulo. Comprado (riscado): `checked_at` preenchido e `cleared_at` nulo. Histórico: `cleared_at` preenchido.
- Sugestões e frequentes calculados no cliente a partir dos itens da mesma lista (inclusive histórico), agrupando por `name_key`. Funções puras em `src/shared/shopping.ts`, testadas.
- Excluir uma lista `custom` faz soft delete da lista e dos itens dela.

## Afazeres (fase 4)
**chores** — comuns + `title`, `due_date` (NULL = sem data), `recurrence` (`daily` | `weekly` | `monthly` | `yearly` | NULL; exige `due_date`), `done_at` (só para afazer sem repetição; preenchido = não aparece mais na lista).

**chore_completions** — comuns + `chore_id`, `completed_by`, `completed_at`, `due_date` (data da ocorrência feita), `undone_at` (NULL = vale).
- `id` determinístico: UUID v5 de `chore_id + due_date` (ou `chore_id + 'once'` sem data). Se os dois marcarem o mesmo afazer offline, é o mesmo registro e o histórico não duplica.
- Ao marcar um afazer com repetição: grava a conclusão e avança `chores.due_date` para a próxima ocorrência (`src/shared/recurrence.ts`, função pura testada: fim de mês, 29/02, virada de ano). Sem repetição: grava a conclusão e preenche `done_at`.
- **Próxima ocorrência (AF-02):** um período depois de `due_date` (dia, 7 dias, mês ou ano), nunca contado do dia em que foi feito: um afazer atrasado há três semanas continua atrasado depois de um toque e avança uma ocorrência por vez. Se o mês de destino é mais curto, vale o último dia dele, e **as ocorrências seguintes partem desse dia** (31/01 → 28/02 → 28/03; anual de 29/02 → 28/02 dali em diante), porque não há coluna com o dia original. Se isso incomodar no uso, uma coluna de âncora pode ser adicionada depois. Se a próxima data passaria de 2100-12-31, a repetição termina: o afazer fica feito e sem `recurrence`.
- **Edição** grava só o que o membro mudou no formulário, e é recusada se o afazer foi feito ou excluído enquanto o formulário estava aberto. Entre aparelhos vale o registro inteiro mais recente: um celular que edita o título offline, antes de baixar a conclusão feita no outro, devolve a data antiga.
- **Desfazer** grava `undone_at` e devolve `due_date`/`done_at` ao que eram, só se o afazer ainda estiver como o toque deixou (e não excluído); marcar de novo limpa `undone_at` no mesmo registro. Se aquela data já tinha uma conclusão válida (a data foi editada de volta e feita outra vez), desfazer não grava `undone_at`: devolve o `completed_by` e o `completed_at` anteriores. Uma conclusão **nunca é excluída** (o `delete` volta `ignored`), e excluir o afazer não exclui as conclusões dele.
- **"Feitos" (AF-05):** as conclusões com `undone_at` NULL, da mais recente para a mais antiga por `completed_at`, inclusive as de afazeres excluídos depois de a conclusão ter chegado ao servidor (uma conclusão feita offline que só chega depois da exclusão volta `ignored` e não entra). O título mostrado é o **atual** do afazer: renomear muda também o que já está no histórico. Fazer a mesma data duas vezes é o mesmo registro, então aparece uma linha só, com quem fez por último. Uma conclusão que chegou ao aparelho antes do afazer dela aparece com um nome genérico até o afazer chegar. Nada é guardado à parte: a tela e os avisos (AF-06) são derivados das duas tabelas no aparelho.
- **Limites:** `title` segue o nome de item (120 caracteres, sem caracteres de controle); `due_date` entre 2000-01-01 e 2100-12-31. O servidor confere que o `id` da conclusão é o UUID v5 do `chore_id` e do `due_date` que ela traz.
- **Sem aumento de `CLIENT_SCHEMA_VERSION`:** o app antigo não conhece as tabelas e não escreve nelas, e o app atualizado baixa as tabelas novas desde o começo (ver `06-pwa-offline.md`).
- "Desfazer" preenche `undone_at` (não exclui) e volta `due_date`/`done_at` ao valor anterior. Marcar de novo a mesma ocorrência limpa `undone_at` com um `client_updated_at` novo. Nunca usar soft delete aqui: como o id é determinístico, uma conclusão excluída nunca mais poderia ser gravada (exclusão é definitiva). O histórico "Feitos" ignora conclusões com `undone_at`.

## Migrations
- Geradas com `drizzle-kit generate` a partir de `src/worker/db/schema.ts`, aplicadas com `wrangler d1 migrations apply`.
- Uma migration aplicada nunca é editada; corrija com uma nova.
- Migrations só **adicionam** tabelas e colunas (opcionais ou com padrão). Nunca renomear nem apagar (ver `06-pwa-offline.md`).
- Seed de desenvolvimento em `scripts/seed-dev.ts`.

## Pendência conhecida (fase 2b)
- O servidor não impede duas listas fixas com a mesma `fixed_key` no mesmo lar; a garantia vem dos ids determinísticos do cliente. Um índice único parcial `(household_id, fixed_key)` exigiria a migration `0002`, porque a `0001` já está em produção desde o fim da 2a; ficou **fora da 2b** (a garantia continua sendo o id determinístico, e um cliente que ignore a regra só consegue duplicar a própria lista fixa dentro do lar dele). Reavaliar se um dia houver outro cliente além do app.
