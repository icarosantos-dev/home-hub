# 06 — PWA e offline

## Instalação
- `manifest.webmanifest`: nome, cores e descrição vindos de `.env.*` (ver `15-configuracao-local.md`), `display: standalone`, `start_url: /`, ícones 192/512 + maskable, `theme_color` neutro.
- **Ícone do app:** o logo do gato (decisão do dono em 2026-12-19, que aceitou que ele e o verde-azulado ficam públicos no repositório). A fonte é `assets/app-icon-source.jpeg`; `pnpm exec tsx scripts/generate-icons.ts` gera os PNGs e o favicon em `public/`. O maskable usa a imagem inteira para o rosto ficar na zona segura. Antes dele havia um ícone neutro (casinha cinza).
- Android/Chrome: prompt de instalação próprio (`beforeinstallprompt`) com botão "Instalar app" em Configurações. Ícones maskable obrigatórios.
- iOS fica fora do escopo de testes (os membros usam Android); só o mínimo (`apple-touch-icon`).

## Service worker (vite-plugin-pwa / Workbox)
- **App shell** (HTML/JS/CSS/ícones/fontes): precache, estratégia cache-first; atualização com aviso "Nova versão disponível — Atualizar".
- **`/api/*`**: nunca cacheado pelo SW (os dados vivem no IndexedDB).
- Navegação offline: fallback para `index.html`.

## Dados locais (Dexie / IndexedDB)
- Uma tabela local para cada tabela sincronizável + `outbox` + `meta` (cursor, usuário, tema).
- A UI lê só do banco local (reatividade com `useLiveQuery`).
- **Um usuário por aparelho.** Cada membro usa o próprio celular; não há troca de usuário com dados de outro na fila.
- Logout apaga o banco local **somente depois** que a `outbox` e a lista "Não enviadas" estiverem vazias (ver AUTH-03). Sem rede e com pendências, ou com itens recusados ainda não dispensados, o logout fica bloqueado.
- Sessão expirada ou inválida (resposta 401): o app mantém banco local e `outbox` intactos, pede login e retoma o envio. Se entrar outro usuário com a `outbox` ainda cheia, o login é recusado com a mensagem do AUTH-03 (nada é descartado).
- Na primeira abertura após o login o app pede `navigator.storage.persist()`, para o Android não limpar o banco local por falta de espaço.

## Outbox e sincronização
1. Ação do usuário → grava no Dexie **e** adiciona mutação na `outbox` (mesma transação local). Exclusões ficam retidas na `outbox` até acabar a janela de "desfazer" (`UNDO_WINDOW_MS = 5000`, 5 s, o mesmo para todo "desfazer"); desfazer dentro da janela só remove a mutação local, sem nada ir ao servidor.
2. `SyncManager` dispara: ao abrir, ao ficar online (`online` event), ao voltar foco, após cada mutação (debounce 1 s) e ao **puxar a tela para baixo**. Sem atualização periódica (COMP-10).
3. Envia a outbox em lotes (`POST /api/sync`) → remove da fila as mutações respondidas; em `ignored`/`rejected`, grava por cima da local a versão `current` do servidor; `rejected` vai para a lista "Não enviadas" em Configurações (que guarda o registro tentado e mostra o nome dele, para nada digitado se perder; ex.: conta criada enquanto o servidor estava revertido para a versão anterior) → busca mudanças (`GET /api/sync?since=`) → aplica localmente → salva novo cursor (só o `cursor` do GET; a resposta do POST não tem cursor).
   - **Ao aplicar** (`current` ou GET), registros com mutação ainda na `outbox` são pulados: a versão local vence até a mutação ser respondida (`04-modelo-de-dados.md` › Regras de gravação). Teste obrigatório: excluir um item, sincronizar durante a janela do "desfazer" e o item não reaparece; editar um registro enquanto um POST está em andamento e a edição não volta atrás.
   - GET respondendo 409 `RESYNC_REQUIRED` é tratado como época trocada (ver Restauração do banco).
4. Falha de rede ou servidor indisponível (sem resposta, 429, 5xx, erro da Cloudflare): trata como offline e tenta de novo com backoff exponencial, sem perder a fila e sem travar a UI (SEG-08). Uma mutação com problema nunca trava a fila: o servidor isola a que falhou e a devolve como `rejected` (ver `05-api.md` › lote que falha no banco). Defesa extra no cliente: se o **mesmo** lote receber 500 três vezes seguidas, o cliente passa a enviá-lo uma mutação por vez, para o resto da fila andar. Background Sync (enviar com o app fechado) fica como ideia futura: os gatilhos acima já cobrem o uso normal.
5. Indicador discreto na UI: "sincronizado", "pendente (3)", "offline".

## Compatibilidade entre versões do app e do servidor
O app fica em cache no celular e pode ficar dias sem atualizar, enquanto o servidor já mudou.
- Toda chamada à API envia `X-Client-Schema: <n>` (versão do formato dos dados, inteiro definido em `src/shared/schema-version.ts`).
- O servidor tem `MIN_CLIENT_SCHEMA`. Abaixo disso responde **426** com `{ "error": { "code": "CLIENT_OUTDATED" } }`.
- Ao receber 426, o app **não** descarta a fila: força a atualização do service worker, recarrega e reenvia. Só **uma** tentativa automática por abertura do app; se o 426 voltar, mostra "Atualize o app" com um botão, sem recarregar em loop. O banco local evolui pelas versões do Dexie.
- Migração do conteúdo da `outbox` entre versões **não é construída agora**: com migrations só aditivas e "só campos enviados", mutações antigas continuam válidas. Ela só entra (com teste) no dia em que `MIN_CLIENT_SCHEMA` subir pela primeira vez.
- **Migrations só adicionam**: novas tabelas e novas colunas opcionais (ou com valor padrão). Nunca renomear nem apagar coluna ou tabela; o que ficar sem uso continua lá. Assim um app um pouco antigo continua funcionando.
- `MIN_CLIENT_SCHEMA` só sobe quando uma mudança realmente quebraria o app antigo (ex.: campo novo obrigatório).

- **Versão 2 (fase 6):** o app passa a conhecer lançamentos previstos. O servidor continua aceitando a versão 1 e só deixa de mandar os `planned` para ela (`04-modelo-de-dados.md` › Previstos), então ninguém é obrigado a atualizar.
- **Tabela nova num app já em uso:** o app antigo ignora a tabela que não conhece, mas avança o cursor por cima das linhas dela. Por isso o cliente guarda no `meta` quais tabelas o cursor cobre (`cursorTables`, só as que o servidor mandou) e, se faltar alguma das que ele conhece, baixa tudo de novo desde o zero. A `outbox` não é tocada. **Limite aceito:** com o servidor revertido para uma versão que ainda não tem a tabela, o app baixa tudo a cada sync até o próximo deploy (pouco dado, um lar só).

## Edições simultâneas
- Regra única: **vale a edição mais recente feita pela pessoa** (`client_updated_at`, sempre maior que o do registro que o aparelho já conhece), registro por registro, mesmo que chegue antes ao servidor a edição mais antiga. Sem tela de conflito nem aviso: com 2 pessoas, editar o mesmo registro ao mesmo tempo é raro.
- Exceção: **exclusão é definitiva**. Alteração que chegue depois para um registro excluído é ignorada.
- Depois de enviar, o cliente grava `current` das mutações não aplicadas e baixa as mudanças (`GET /api/sync`), então os dois aparelhos convergem para o mesmo estado.

## Restauração do banco
Se o servidor responder com `epoch` diferente do guardado (ou com 409 `RESYNC_REQUIRED`), o app envia a `outbox`, limpa os dados sincronizados e baixa tudo de novo. A `outbox` e a lista "Não enviadas" nunca são limpas nesse processo. Ver `04-modelo-de-dados.md`.

## Por fase
- **Fase 1b:** app shell offline + login + tema em cache. Sem internet, o app abre mostrando o último membro que entrou neste aparelho (guardado em `localStorage`, sem senha nem token, e apagado no logout ou quando o servidor diz que não há sessão); sem esse registro, mostra "Sem conexão com o servidor". Os ícones são genéricos (`scripts/generate-icons.ts`) e o manifest vem de `APP_*` (`scripts/build/manifest.ts`). Perfil e tema usam a API direto (`/api/me`), sem outbox; sem internet, essas opções ficam desativadas ("Conecte-se para alterar").
- **Fase 2a (feita):** `src/client/lib/db` (Dexie, `outbox`, dono do aparelho), `src/client/lib/sync` (motor `sync-engine.ts` e gerenciador `sync-manager.ts`; `syncNow()` espera a execução em andamento) e `src/client/features/sync` (indicador, "Não enviadas"), com os cenários offline em `offline-scenarios.test.ts` e `sync-engine.test.ts` sobre um servidor falso (`src/client/test/fake-sync-server.ts`). Exportação e restauração: `14-backup.md`.
- **Abrir sem sinal (PWA-01):** o app abre pela cópia do service worker e pelo último membro lembrado; `GET /api/me` tem limite de 4 s (`FETCH_ME_TIMEOUT_MS`), porque sinal fraco ou Wi-Fi sem internet deixa o pedido pendurado em vez de falhar, e sem o limite a tela ficava em "Carregando…" por minutos. Cobertos em `tests/e2e/offline-open.spec.ts`.
- **Fase 2b (feita):** `src/client/features/shopping` (telas, `shopping-data.ts` com as gravações locais, `FixedListsKeeper` que cria as listas fixas após o sync) e as regras puras em `src/shared/shopping.ts`. Toda gravação local acorda o sync (gancho de criação na `outbox`, em `src/client/lib/sync/app-sync.ts`), que espera 1 s para juntar toques seguidos. Teste de ponta a ponta com dois "celulares": `tests/e2e/shopping.spec.ts`.
- **Fase 2 (lista de compras):** sync completo nasce aqui, com dados de baixo risco: outbox, paginação por linhas, época, lotes, backoff, retenção de exclusões, versão do app (426) e os testes de cenários offline (modo avião, dois aparelhos, reenvio atrasado, restauração).
- **Fases 3–7:** cada módulo nasce usando o banco local e o sync já validado.
