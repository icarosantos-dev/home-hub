# 12 — Qualidade: test first, CI/CD e testes de mutação

Três princípios obrigatórios para todo o projeto. Valem para qualquer pessoa ou agente (inclusive o Claude Code) que escrever código aqui.

## 1. Test first
Nenhum código de produção sem um teste que falhou antes.

Ciclo para toda mudança de comportamento (feature ou bug):
1. **Vermelho:** escreva o teste a partir do requisito (`FIN-01`, `AF-03`...) ou da reprodução do bug. Rode e confirme que **falha pelo motivo certo**.
2. **Verde:** escreva o mínimo de código para passar.
3. **Refatorar:** melhore o código com os testes verdes.

Regras:
- Os critérios de aceite de `02-requisitos.md` viram testes antes da implementação. O nome do teste cita o ID: `it('FIN-01: registra despesa com data padrão hoje', ...)`.
- Correção de bug começa com um teste que reproduz o bug.
- Em PR, o histórico de commits deve mostrar o teste antes ou junto da implementação (nunca "add tests" depois de tudo).
- Exceções (não exigem teste first): estilos puramente visuais, configuração de ferramentas, docs. Mesmo assim, comportamento de UI (o que aparece, o que acontece ao tocar) é testado.
- Para o Claude Code: ao implementar algo, primeiro escreva e rode os testes mostrando que falham, depois implemente. Não altere um teste para fazê-lo passar sem explicar o porquê no PR.

## 2. Pirâmide de testes
| Nível | Ferramenta | Onde | O que cobre |
|---|---|---|---|
| Unitário | Vitest (Node) | `src/shared/**`, `src/worker/services/**`, lógica pura do cliente (`lib/sync`) | dinheiro, datas, recorrência, agregações do painel, merge do sync, hash de senha |
| Componente | Vitest + Testing Library (jsdom) | `src/client/**` | comportamento das telas e formulários |
| API / integração | Vitest + `@cloudflare/vitest-pool-workers` (D1 local real) | `src/worker/**` | rotas, sessão, isolamento por household, migrations |
| E2E | Playwright (viewport mobile) | `tests/e2e/` | só 3–4 cenários de fumaça: login, item na lista de compras offline, nova despesa. O resto fica nos testes de componente |

Para que os testes de mutação sejam baratos e eficazes, **regra de negócio fica em funções puras** (`src/shared`, `services/`), e rotas/componentes ficam finos.

## 3. Testes de mutação
Cobertura de linha diz que o código rodou, não que o teste verificou algo. Testes de mutação alteram o código de propósito (trocam `>` por `>=`, removem uma linha, invertem uma condição) e conferem se algum teste falha. Mutante que sobrevive = teste fraco ou código desnecessário.

- **Ferramenta:** StrykerJS com `@stryker-mutator/vitest-runner`.
- **Escopo:** só `src/shared/**` (dinheiro, datas, fatura, parcelas, saldos, recorrência, regras do sync), onde um erro custa caro e os testes rodam em Node puro.
- **Fora do escopo:** componentes, rotas, middleware, configs, tipos, arquivos gerados, migrations. Esses são cobertos pelos testes de componente e de API.
- **Meta única:** mutation score mínimo de **80%** no escopo (`break: 80`).
- **Quando roda:** manualmente (`pnpm test:mutation`) ao fechar cada fase, como parte da definição de pronto da fase. **Não é portão de PR** nem roda no CI a cada push.
- Mutante sobrevivente deve ser resolvido com um teste melhor ou removendo o código morto. Ignorar um mutante (`// Stryker disable next-line ...`) exige comentário com o motivo (ex.: mutante equivalente).
- **Como rodar:** `pnpm test:mutation` (cerca de 8 min ao fim da fase 3; rode sem outra suíte em paralelo). Usa `stryker.config.json` e roda só os testes de `src/shared` (`vitest.mutation.config.ts`, Node puro). O plugin do Vitest é declarado em `plugins` porque o pnpm isola os pacotes e o Stryker não o acharia sozinho.
- **Relatório:** HTML na pasta reports/mutation, só na sua máquina (a pasta é ignorada pelo git). Como a execução é manual e não roda no CI, não há artefato de workflow: o relatório mostra o código-fonte e não deve circular fora do repositório.
- **Mutante equivalente** (o código mutado se comporta igual) se resolve de preferência simplificando o código, para o mutante deixar de existir. Só quando isso não for possível entra `// Stryker disable next-line <Mutador>: <motivo>`. Hoje há dois, nas fronteiras da curva sRGB de `contrast.ts`, onde as duas partes da curva se encontram.
- **Primeira medição (2026-12-08):** 68,07% (`profile.ts` sem nenhum teste em `src/shared`), depois de testes com valores de referência e casos de fronteira, 100%. Todo arquivo novo em `src/shared` precisa de teste ao lado, no mesmo PR.

## 4. CI/CD (GitHub Actions)
Tudo que chega em `main` passou pelos portões abaixo; nada é publicado manualmente.

### Economia de processamento
O GitHub Actions é gratuito para repositório público; as regras abaixo são só bom senso:
- `ci.yml` roda em PR **marcado como pronto** (não em rascunho); em rascunho, as checagens ficam nos hooks locais.
- `concurrency` com `cancel-in-progress`: um push novo cancela a execução anterior do mesmo PR.
- Cache de dependências (pnpm).

### Em todo pull request pronto (`ci.yml`)
1. `pnpm install --frozen-lockfile`
2. Lint + format check
3. Typecheck
4. Testes unitários, de componente e de API
5. Build
6. E2E de fumaça (`pnpm test:e2e`): `scripts/e2e/server.ts` apaga `.wrangler/e2e`, aplica as migrations num D1 local **só do E2E** (nunca o do `pnpm dev`), cria o Membro A com senha temporária fixa, compila com valores genéricos (`--mode e2e`: o nome real do app nunca entra no build, em print ou em trace) e sobe o `vite preview` (workerd, CSP e `_headers` reais). Só Chromium (trata `localhost` como seguro, então o cookie `__Host-` funciona sem HTTPS). Sem trace, print ou vídeo. O teste falha também por qualquer erro de console ou violação de CSP (só os 401 esperados do fluxo são ignorados). Roda antes do build de produção porque escreve em `dist/`
7. Checagem de segredos e dados pessoais (gitleaks + lista de palavras proibidas) e `pnpm check:docs`
8. `pnpm audit --prod --audit-level high` (falha com vulnerabilidade alta ou crítica em dependência de produção; SEG-09)

### Teste no celular (`pnpm dev:phone`) — obrigatório quando o PR mexe em
- service worker, manifest ou ícones (`src/client/sw.ts`, `public/`);
- dados locais e sincronização (`src/client/lib/db`, `src/client/lib/sync`, `/api/sync`);
- aplicação do tema antes da primeira pintura;
- login e sessão.

Roteiro mínimo (registrar no PR): instalar o app no Android → abrir → ativar modo avião → registrar algo → voltar a rede → conferir a sincronização em outro aparelho → conferir o tema.
Os demais PRs não precisam. Ver `03-arquitetura.md` (túnel HTTPS temporário, sem ambiente extra).

### Em `main` (`deploy.yml`)
1. Repetir os portões 1–6 (sempre: o rebase merge muda os SHAs e o Actions é grátis em repositório público)
2. `wrangler d1 migrations apply --remote` (migrations só aditivas/compatíveis com a versão anterior)
3. `wrangler deploy`
4. Smoke test pós-deploy (`/api/health`, carga da página e cabeçalhos de segurança em `/` e em `/api/health`: CSP, HSTS, `nosniff`, `Referrer-Policy`; SEG-10)
5. Falhou o smoke test → `wrangler rollback` automático e workflow vermelho
   - **Limitação conhecida:** o Bot Fight Mode da Cloudflare não pode ser liberado por regra no plano grátis, e a zona pode hospedar outros sites, então ele fica ligado. Os IPs do GitHub Actions são desafiados (403 com o cabeçalho `cf-mitigated`). O smoke test reconhece isso, imprime "inconclusivo" e **não** faz rollback, porque o resultado não diz nada sobre a saúde do app. Falhas reais (outro status, corpo errado, erro de rede) continuam derrubando o deploy.
   - **Por isso, depois de cada deploy, rodar `pnpm smoke` da máquina do dono** (com `PROD_URL` do `.env.prod`) e conferir que imprime "ok". Registrar no PR. A falha da checagem automática não é motivo para pular esta.

**Higiene do log (repositório público = log público):**
- Valores de produção (`APP_*`, `PROD_URL`) vêm de **Secrets** do ambiente `production` (mascarados), nunca de Variables.
- A saída do `wrangler deploy` é redirecionada para arquivo e só o resultado (ok/erro) vai para o log, porque ela imprime a URL publicada. Em caso de erro, vão até 10 linhas de erro (`ERROR`/`code:`) com qualquer endereço trocado por `<url>`; os Secrets já saem mascarados pelo GitHub.
- O smoke test lê a URL de `PROD_URL` e imprime só "ok"/"falhou" e o status HTTP; nunca `curl -v` nem a URL.
- Nada de `set -x`, `env` ou `printenv` nos passos que usam segredos.
- Ao revisar um PR que mexe em workflow, ler o log da primeira execução procurando dado sensível.

### Segurança dos workflows (SEG-09)
- Toda action de terceiros fixada por SHA do commit (não por tag); o Dependabot atualiza os SHAs.
- `permissions:` mínimas declaradas em cada workflow (padrão `contents: read`).
- Nunca usar `pull_request_target` nem rodar código de PR de fork com segredos.

### Regras do repositório
- `main` protegida: PR obrigatório, checks obrigatórios verdes, histórico linear.
- Dependabot para dependências, **mensal e agrupado** (um PR por mês), passando pelos mesmos portões.
- Nada de pular, desativar ou marcar teste como `skip` para deixar o CI verde.

## Testes de segurança (SEG-01..12)
- Ficam em `*.security.test.ts`, ao lado do código, e o nome cita o ID (`it('SEG-01: grava payload de injeção como texto', ...)`).
- Nascem na fase em que a superfície aparece: login (SEG-01, 04, 05, 11) na fase 1b; sync (SEG-01, 02, 06, 07, 08) na fase 2a; cada módulo novo repete SEG-01, 02, 03 e 06 para os seus campos.
- Lista fixa de payloads em `tests/fixtures/attack-payloads.ts` (injeção de SQL, XSS, textos enormes, Unicode estranho, números fora do limite), reaproveitada por todos.
- Ao fechar cada fase: rodar o health check do Floorplan e conferir a tabela de `07-autenticacao-e-seguranca.md` › Resistência a ataques.

## Consistência da documentação (`pnpm check:docs`)
Script `scripts/check-docs.ts`, curto, roda no hook `pre-push` e no CI. Regras:
- todo link Markdown (arquivo ou pasta) citado em `docs/` e no `CLAUDE.md` existe;
- todo caminho de arquivo citado entre crases existe (nome sem pasta vale se existir um arquivo com esse nome em qualquer lugar do repositório);
- todo ID de requisito citado (docs e testes `it('FIN-08: ...')`) existe em `02-requisitos.md`; em faixas como `FIN-01..05` conferem-se as duas pontas.

Os docs citam arquivos de código de fases futuras. Esses caminhos ficam em `scripts/planned-paths.json`: citar um caminho que não existe e não está na lista **falha**, e um caminho da lista que passa a existir também **falha** (a lista só encolhe, remova a entrada ao criar o arquivo). Nunca adicione à lista um caminho de arquivo que já deveria existir.

## Dados pessoais
Regra completa em `10-convencoes.md` › Dados sensíveis.
- **gitleaks** (ferramenta pronta) no hook `pre-commit` e no CI, para segredos.
- Lista de palavras proibidas (`PERSONAL_DATA_DENYLIST`: nomes, e-mails, cidade, domínio...) checada no mesmo hook, lida do `.env.dev`; no CI vem de um Secret do GitHub. A lista nunca fica no repositório.
- **O hook local é a proteção de verdade:** se o CI acusar algo num PR, o dado já está público. Nunca usar `git commit --no-verify`.
- Logs do Worker: o lint proíbe `console.*` fora de `logEvent({ code, route, requestId })`, que pelo tipo não aceita dados do usuário (ver `10-convencoes.md`).
- Artefatos do CI (relatórios, screenshots, traces) só com dados fictícios.

## Definição de pronto (complementa o CLAUDE.md)
- Testes escritos antes, todos verdes.
- Ao fechar a fase: mutation score de `src/shared` acima do `break`.
- CI verde; deploy em produção feito pelo pipeline.
