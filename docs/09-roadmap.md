# 09 — Roadmap

Cada fase termina com deploy em produção e o módulo **em uso real**. Toda fase que cria campos ou rotas novos inclui os testes SEG da sua superfície (`12-qualidade-e-testes.md` › Testes de segurança). A conferência de um módulo (ex.: um mês de saldos batendo) pode correr em paralelo à fase seguinte; ela não trava o início da próxima. Toda fase segue `12-qualidade-e-testes.md`: testes antes do código. Ao fechar a fase: mutação de `src/shared` acima da meta e Floorplan atualizado (com health check).

Ordem revisada em 2026-12-05 (revisão técnica): a lista de compras vem antes das finanças para ser o **piloto do sync** com dados de baixo risco; finanças já nascem com cartão mínimo, para o mês ficar completo; afazeres, que são pequenos, vêm logo depois.

## Fase 0 — Especificação (concluída em 2026-12-05)
- [x] Docs revisados e decisões dos ADRs aceitas
- [x] Detalhar a lista de compras (entrevista feita em 05/12/2026)
- [x] Detalhar os afazeres (entrevista feita em 05/12/2026)
- [x] **Antes de qualquer código (pedido do dono):** definir o visual dos dois temas (D-03) — ver `08-temas-e-ui.md`
- [x] Revisões técnicas das specs aplicadas (duas rodadas, 05/12/2026)
- [x] Repositório público criado no GitHub com esta estrutura (autor dos commits com e-mail `noreply` do GitHub; ver `10-convencoes.md` › Dados sensíveis)

## Fase 1 — Base instalável (concluída em 2026-12-08)
### 1a — Infraestrutura mínima
Objetivo: um "olá mundo" em produção com o pipeline funcionando. Sem funcionalidade de usuário.
- [x] Projeto Vite + React + TS + Tailwind; Worker Hono servindo a SPA; `/api/health`
- [x] `.env.dev`/`.env.prod` e **Secrets** do ambiente `production` no GitHub (`15-configuracao-local.md`); domínio no painel da Cloudflare
- [x] Lint/format (ESLint + Prettier, D-01), typecheck, Vitest; hooks locais (lefthook) com gitleaks e lista de palavras proibidas
- [x] Validar o risco R-05 (domínio x deploy) com um exemplo mínimo (2026-12-05: o Custom Domain sobreviveu ao deploy do pipeline)
- [x] CI (lint, typecheck, testes, build, dados pessoais, `check:docs`, `pnpm audit`) com actions fixadas por SHA e `permissions` mínimas (SEG-09), e deploy automático do `main` com smoke test e rollback, **sem imprimir URL nem valores no log**; `main` protegida.  O smoke test do pipeline fica "inconclusivo" por causa do Bot Fight Mode (`12-qualidade-e-testes.md`): conferir com `pnpm smoke` depois de cada deploy
- [x] `pnpm dev:phone` (túnel HTTPS temporário para testar no celular; falta o dono instalar o `cloudflared` e preencher `DEV_TUNNEL_ALLOWED_MAIL`)
**Pronto quando:** um PR de exemplo passa pelos portões e vai para produção sozinho, e o log do workflow não mostra domínio nem nome do app.

### 1b — Login, temas e PWA
- [x] **Primeiro:** validar o risco R-06 (PBKDF2 x limite de 10 ms de CPU) com uma medição em produção (2026-12-08: 100 mil iterações custaram 16 a 17 ms de CPU e nenhuma das 11 chamadas falhou; ver abaixo)
- [x] Schema núcleo (households, users, sessions, login_attempts, sync_counter com época) + migrations
- [x] Scripts `create-user` e `disable-user`; login (rate limit por conta no D1 + regra gratuita do WAF por IP, tempo igual para e-mail inexistente), logout, troca obrigatória de senha temporária, `/api/me`
- [x] Layout com navegação inferior e páginas vazias dos módulos
- [x] Contrato de tema + dois temas, **um modo cada** (`tema-a` claro, `tema-b` escuro) (TEMA-01..03)
- [x] PWA instalável, app shell offline, aviso de nova versão, `navigator.storage.persist()`; CSP com hash do script de tema via `_headers` gerado no build
- [x] Testing Library e Playwright configurados (primeiro E2E de fumaça: login, troca de senha obrigatória e sair, em Chromium com viewport de celular)
- [x] Resistência a ataques da base (SEG-01, 02, 03, 04, 05, 07, 10, 11): lint de segurança (testado em `scripts/eslint-security.test.ts`), limites de entrada, cabeçalhos em `_headers` e no Hono, testes `*.security.test.ts` do login (inclui ausência de CORS), regras dos workflows travadas em `scripts/workflows.test.ts` (SEG-09)
- [x] Painel da Cloudflare (dono, com aviso do Claude Code): HTTPS + HSTS, Free Managed Ruleset, rate limiting em `/api/*`, alerta de DDoS por e-mail (`07-autenticacao-e-seguranca.md` › Resistência a ataques)
  - Feito em 2026-12-08 e conferido de fora:
    - **Rate limiting:** a única regra do plano Free (que vinha do template de credenciais vazadas) foi editada para `starts_with(http.request.uri.path, "/api/")`, por IP, **30 requisições por 10 s**, bloqueio de 10 s (a 31ª requisição seguida recebe 429 e volta ao normal em ~15 s). Os dois membros em casa dividem o mesmo IP público e o mesmo limite: reavaliar com o uso real do sync (fase 2a).
    - **HTTPS e HSTS:** `http://` responde 301 para `https://`; `Strict-Transport-Security: max-age=15552000` (6 meses) com `includeSubDomains`, sem `preload`. O `includeSubDomains` vale para todos os subdomínios da zona: nenhum deles pode depender de HTTP. Decisão do dono (2026-12-08): manter ligado, porque nada na zona deve usar HTTP.
    - **Free Managed Ruleset:** não há botão no painel (vem ativo por padrão no plano Free). Confirmado por teste: três requisições com padrões de ataque clássicos e inofensivos (estilo log4j em cabeçalho e em `User-Agent`, estilo shellshock) recebem 403 na borda, e a requisição de controle recebe 200.
    - **Alerta de DDoS:** criado pelo dono em Notifications (nível da conta), entrega por e-mail. Só aparece no painel, então não é verificável de fora.
- [x] Perfil e tema em Configurações (AUTH-04, TEMA-01, TEMA-03): `PATCH /api/me` (nome, cor entre as 8 fixas, tema), cor única por lar (`409 COLOR_TAKEN`), troca de tema salva na conta e aplicada no mesmo instante; testes de segurança em `me.security.test.ts`
- [x] Floorplan gerado a partir do código; risco R-02 validado (resultado e limitação em `13-mapa-de-integracoes-floorplan.md`)
- [x] Mutação de `src/shared` (StrykerJS, `pnpm test:mutation`): 100% de mutantes mortos (meta: 80%), com `break: 80`
**Pronto quando:** os dois conseguem instalar o app no celular, entrar, ver seu tema e abrir o app sem internet.
- **Encerramento (2026-12-08):** critério conferido pelos dois membros em celular real (instalar, entrar, tema, abrir sem internet; no caminho saiu o ajuste da barra do navegador, ver `08-temas-e-ui.md`). Mutação de `src/shared` em 100% (meta 80%). Floorplan refeito do código, com o health check sem achados (risco R-02 validado). Smoke test pós-deploy verde e E2E de fumaça no CI.

## Fase 2 — Sync e lista de compras (concluída em 2026-12-10)
### 2a — Sync e backup
- [x] Sync completo (SYNC-01): Dexie + outbox + `/api/sync` com paginação por linhas, época (e 409 `RESYNC_REQUIRED`), lotes de 10, backoff, retenção de exclusões para o "desfazer", versão do app (426, sem loop), `current` em `ignored`/`rejected` (sem sobrescrever registro com pendência na `outbox`), pai excluído como `ignored` e lista "Não enviadas"
- [x] Testes de cenários offline: modo avião, dois aparelhos, reenvio atrasado, edição antiga, relógio adiantado e atrasado, restauração (época nova), API respondendo 429/503 (SEG-08), pai e filho criados no mesmo lote, lote com uma mutação que falha no banco, item adicionado offline numa lista apagada pelo outro, exclusão sincronizada durante a janela do "desfazer", carga inicial com muitos buracos na numeração
- [x] Testes de segurança do sync (SEG-01, 02, 06, 07)
- [x] **Exportação JSON/CSV + `restore-from-json` com teste de ida e volta** (GER-05, `14-backup.md`), genérica para todas as tabelas, antes de qualquer dado real
**Pronto quando:** o teste de ida e volta da restauração passa e dois aparelhos convergem nos testes offline.

### 2b — Lista de compras
- [x] Listas fixas (criadas pelo cliente, ver `04-modelo-de-dados.md`) e próprias, itens (editar e excluir), marcar e limpar comprados (COMP-01..05, COMP-11)
- [x] Sugestões, frequentes e aviso de repetido (COMP-06..08), regras puras em `src/shared/shopping.ts`
- [x] Offline total e puxar para atualizar (COMP-09, COMP-10), com o teste E2E da ida ao mercado sem sinal
**Pronto quando:** uma ida ao mercado sem sinal funciona do começo ao fim, e o outro celular vê as mudanças depois.
- **Verificação (2026-12-09):** teste E2E da ida ao mercado offline com dois contextos passa; mutação de `src/shared` em 96,9% (meta 80%); Floorplan refeito sem achados novos. Teste manual no celular real feito pelo dono em 2026-12-10, sem problemas aparentes; erros que surgirem no uso são corrigidos como bug (teste que reproduz primeiro).

## Fase 3 — Finanças básicas com cartão mínimo (F1)
- [x] Contas com saldo inicial (FIN-01): cadastrar, editar, arquivar e total. Sem lançamentos ainda, o saldo é o inicial; a conta com movimentos (critério de aceite do FIN-01) entra com FIN-02..05 e FIN-08. Teste no celular (`pnpm dev:phone`) feito pelo dono em 2026-12-10, sem problemas aparentes; em produção desde o mesmo dia e conferido no app instalado
- [x] Despesas, receitas e transferências (FIN-02..05), só com contas: o cartão entra no bloco seguinte. A lista nasceu com os 30 lançamentos mais recentes e depois deu lugar ao extrato (FIN-09). Teste no celular (`pnpm dev:phone`) feito pelo dono em 2026-12-11, sem problemas aparentes
- [x] Cartões (cadastro) e gasto no cartão pela data da compra, com mês da fatura calculado e corrigível à mão (FIN-11, FIN-12, regra do FIN-13), e pagamento de fatura (FIN-15), para a conta corrente bater com o banco desde já. Compra no dia do fechamento vai para a fatura seguinte (R-03 decidido em 2026-12-11). Fora deste bloco: tela da fatura, parcelas automáticas, estorno e limite disponível. Teste no celular (`pnpm dev:phone`) feito pelo dono em 2026-12-11, sem problemas aparentes
- [x] Categorias padrão, criar, editar, arquivar (FIN-06), feitas antes dos lançamentos com o acordo do dono, porque toda despesa e receita exige uma. Teste no celular (`pnpm dev:phone`) feito pelo dono em 2026-12-10, sem problemas aparentes
- [x] Etiquetas (FIN-07): nascem junto com o formulário de lançamento, onde são digitadas, com sugestão das existentes e chips na lista (migration 0006, só adiciona). Ainda sem tela para arquivar ou recolorir etiquetas: o servidor e o app já aceitam, a tela ficou fora do extrato (FIN-09) e entra quando o dono pedir. Teste no celular (`pnpm dev:phone`) feito pelo dono em 2026-12-16, sem problemas aparentes
- [x] Ajuste rápido de saldo (FIN-08): botão em cada conta, sem migration; o ajuste não é editado, só excluído e refeito. Teste no celular (`pnpm dev:phone`) feito pelo dono em 2026-12-16, sem problemas aparentes
- [x] Extrato do mês com filtros (FIN-09): ocupa o lugar da lista de lançamentos recentes em Finanças, só no app (sem rota nova no servidor e sem migration). Teste no celular (`pnpm dev:phone`) feito pelo dono em 2026-12-16, sem problemas aparentes
- [x] Painel: resumo do mês e saldos (FIN-10) e tela Início, só no app (sem servidor e sem migration). Teste no celular (`pnpm dev:phone`) feito pelo dono em 2026-12-16, sem problemas aparentes
**Pronto quando:** os dois registram todos os gastos do mês, inclusive no cartão. A conferência "um mês inteiro com saldos batendo com os bancos" corre em paralelo à fase 4.
- **Verificação (2026-12-16):** testes E2E das finanças a 360 px passam (cartão, etiquetas, ajuste, extrato e resumo do mês); mutação de `src/shared` em 96,2% (meta 80%); Floorplan refeito sem achados altos ou médios. Teste manual do painel e do Início no celular feito pelo dono em 2026-12-16, sem problemas aparentes; fase dada por concluída pelo dono no mesmo dia.

## Fase 4 — Afazeres
- [x] Lista de afazeres com data e repetição opcionais (AF-01..04), com as tabelas `chores` e `chore_completions` (migration 0007, só adiciona). Teste no celular (`pnpm dev:phone`) feito pelo dono em 2026-12-16, sem problemas aparentes
- [x] Histórico "Feitos" e avisos dentro do app (AF-05, AF-06), só no app (sem servidor e sem migration). Teste no celular (`pnpm dev:phone`) feito pelo dono em 2026-12-16, sem problemas aparentes
**Pronto quando:** os dois usam a lista para lembrar um ao outro, e os afazeres repetidos reaparecem sozinhos.
- **Verificação (2026-12-16):** testes E2E dos afazeres com dois aparelhos a 360 px passam; mutação de `src/shared` em 96,0% (meta 80%); Floorplan refeito sem achados altos ou médios. Os dois blocos testados no celular pelo dono em 2026-12-16; fase dada por concluída pelo dono no mesmo dia.

## Fase 5 — Faturas e parcelas (F2) (concluída em 2026-12-17)
- [x] Tela da fatura: atual, próxima e anteriores, com status (FIN-13, FIN-15), só no app (sem servidor e sem migration). Teste no celular feito pelo dono em 2026-12-17, sem problemas
- [x] Parcelamento (FIN-14): compra no cartão em 2 a 48 vezes, "3/10" no extrato e na fatura, editar e excluir só esta parcela ou esta e as próximas (migration 0008, só adiciona). Teste no celular feito pelo dono em 2026-12-17, no app em produção, sem problemas
**Pronto quando:** a fatura do app bate com a do banco em pelo menos um ciclo completo. A conferência depende de uso real e corre em paralelo à fase 6.
- **Verificação (2026-12-17):** testes E2E das faturas e do parcelamento com dois aparelhos a 360 px passam; mutação de `src/shared` em 95,9% (meta 80%); Floorplan refeito sem achados altos ou médios. Os dois blocos testados no celular pelo dono em 2026-12-17; fase dada por concluída pelo dono no mesmo dia, com a conferência contra o banco ainda em aberto.

## Fase 6 — Previsão e contas a pagar (F3) (código entregue; aguarda conferência com um mês de uso real)
- [x] Recorrentes previstos com geração idempotente que nunca sobrescreve edição humana (FIN-16, FIN-17): tela de Recorrentes e geração no aparelho (migration 0009, só adiciona); os previstos só aparecem a partir do próximo bloco. Teste no celular pendente
- [x] Contas a pagar e receitas previstas (FIN-18, FIN-19): lista por status, confirmação com valor e data reais e pular o mês (migration 0010, `confirmed_at`, só adiciona). Teste no celular pendente
- [x] Previsão do fim do mês e alertas no app (FIN-20, FIN-21): só no app, sem servidor e sem migration. Teste no celular pendente; a fase fecha depois de a previsão ser conferida num mês de uso real
**Pronto quando:** as contas fixas do mês aparecem sozinhas e a previsão do fim do mês fica a poucos reais do real.

## Fase 7 — Relatórios e conferência (F4) (atual)
Começada em 2026-12-17 a pedido do dono, em paralelo à conferência da fase 6.
- [x] Gastos por categoria, evolução mensal, totais por etiqueta (FIN-23..25): só no app, sem servidor e sem migration. Teste no celular pendente
- [ ] Conferência detalhada com o extrato (FIN-22), por último: pode ser cortada se o ajuste rápido (FIN-08) bastar. **Adiada pelo dono em 2026-12-17**, até um ou dois meses de uso real: se os ajustes de saldo forem raros e de poucos reais, é cortada; se forem frequentes ou grandes e incomodarem, é feita
- [x] Revisar a lista de ideias futuras com o dono (2026-12-17): o resultado está em "Depois da fase 7"

## Depois da fase 7 — melhorias aprovadas
Escolhidas pelo dono em 2026-12-17, na revisão das ideias futuras. Uma por vez, nesta ordem:
1. [x] **Gerenciar etiquetas** (renomear, mudar a cor, arquivar) (FIN-07): tela em `/configuracoes/etiquetas`, sem migration; renomear move lançamentos e recorrentes para a etiqueta do novo nome. Teste no celular pendente
2. [ ] **Orçamento por categoria**
3. [ ] **Notificações no celular** (contas vencendo e afazeres do dia)
4. [x] **Polimento visual** (pedido do dono em 2026-12-19, fora da ordem acima; não bloqueia a conferência da fase 6): o app inteiro passa a seguir o layout de um modelo escuro de Finanças, nos dois temas. Só a aparência muda: telas, fluxos, textos e regras ficam como estão. Um PR em rascunho por etapa, cada um com `/code-review`, CI verde, conferência em 360 px nos dois temas e capturas com dados fictícios aprovadas pelo dono:
   1. [x] Base (tokens, cabeçalho, barra inferior, botão "+", cartões) e a tela principal de Finanças
   2. [x] Subtelas de Finanças (contas a pagar, recorrentes, relatórios, faturas, categorias, etiquetas) e formulários
   3. [x] Início
   4. [x] Compras e Afazeres
   5. [x] Configurações e telas restantes. Teste no celular pendente (barra de gestos do Android; arrastar para excluir em Compras)

Esperam alguém sentir falta: envio com o app fechado, mercado por seção, modo claro/escuro em cada tema. Importar extrato (OFX/CSV) se decide junto com a FIN-22. Não entram por ora: metas de economia, anexar comprovante, prévia do tema.

## Riscos a validar
| ID | Risco | Quando validar | Plano B |
|---|---|---|---|
| R-02 | Floorplan não ligar telas às rotas Hono | Fase 1b | **Validado (2026-12-08):** liga, se o roteador se chamar `app`, `router` ou `*Router`; limitação do método na linha de baixo registrada em `13-...` |
| R-03 | Regra de fechamento de fatura diferente nos cartões reais | Fase 3 | **Decidido (2026-12-11):** compra no dia do fechamento vai para a fatura seguinte; o campo "Fatura" da compra corrige caso a caso. Campo por cartão só se virar rotina |
| R-05 | Domínio configurado no painel ser removido ou alterado por um `wrangler deploy` | Fase 1a | Declarar o domínio no `wrangler.jsonc` a partir de um **Secret** do CI (nunca Variable), sem imprimi-lo no log, mantendo-o fora do repositório |
| R-06 | PBKDF2 com 100 mil iterações passar do limite de 10 ms de CPU por requisição do plano gratuito | Início da fase 1b | Reduzir as iterações até caber (senha mínima fica em 12 caracteres) e manter o limite de tentativas por conta (`07-autenticacao-e-seguranca.md`) |

Risco R-06 medido em 2026-12-08 (endpoint temporário, já removido): PBKDF2-SHA-256 com 100.000 iterações gastou 16 a 17 ms de CPU por requisição (`wrangler tail`), acima dos 10 ms nominais, e mesmo assim as 11 chamadas em produção terminaram com sucesso, sem o erro 1102. Ou seja, o limite não é cortado no 10º ms, mas não há garantia. Decisão do dono (2026-12-08): manter 100.000 iterações por enquanto; se o erro 1102 aparecer no login real, aplicar o plano B (reduzir as iterações até caber, sem migration, porque cada usuário guarda as suas). Conferir o `cpuTime` do login quando ele existir (fase 1b).

Risco R-05 encerrado em 2026-12-05 (fase 1a): o Custom Domain ligado no painel sobreviveu ao `wrangler deploy` do pipeline, então o plano B (domínio no `wrangler.jsonc` a partir de um Secret) não é necessário.

Riscos encerrados na revisão de 2026-12-05: R-01 (Stryker com o pool de Workers) deixou de existir, porque a mutação ficou só em `src/shared` (Node puro); R-04 (limpeza do armazenamento local) virou padrão na fase 1b (`navigator.storage.persist()`).

## Decisões em aberto
| ID | Decisão | Prazo | Recomendação atual |
|---|---|---|---|
| D-01 | ESLint + Prettier ou Biome | **Decidido** (2026-12-05) | ESLint (flat config) + Prettier: cobre com plugins prontos todas as regras de `10-convencoes.md` (complexidade, imports entre camadas, SQL e `innerHTML` proibidos, `console` só em `logEvent`, comentário obrigatório em funções); o Biome exigiria plugins GritQL escritos à mão |
| D-02 | Biblioteca de gráficos | **Decidido** (2026-12-17) | Nenhuma: barras em SVG próprio (ADR-0008) |
| D-03 | Visual dos dois temas | **Decidido** (2026-12-05) | `tema-a` Rosa (claro) e `tema-b` Grafite (escuro), mesmo layout; ver `08-temas-e-ui.md` |
| D-04 | Domínio | **Decidido** | Usar um subdomínio do domínio que o dono já tem na Cloudflare (Workers Custom Domain, HTTPS automático, sem custo extra). Sem ambiente de preview: teste no celular via túnel temporário (`pnpm dev:phone`). Domínio configurado no painel da Cloudflare, fora do repositório e fora dos logs. |
