# 10 — Convenções

## Idioma
- Código, identificadores, nomes de arquivo, mensagens de commit: **inglês**.
- Textos da UI e documentação: **pt-BR**. Strings da UI centralizadas em `src/client/i18n/pt-BR.ts` (sem lib de i18n por ora).

## Código
- TypeScript `strict`. Sem `any` sem justificativa.
- Lint/format: ESLint (flat config) + Prettier (decisão D-01 em `09-roadmap.md`).
- Organização por **feature** no cliente (`features/finances/{components,hooks,pages,db.ts}`).
- Componentes de UI genéricos em `src/client/components/ui/`.
- Funções puras de regra de negócio (dinheiro, datas, recorrência, agregações) em `src/shared/` com testes unitários.
- Nada de `Date` ingênuo para datas de calendário: usar helpers de `src/shared/date.ts`.

## Clean code (obrigatório)
O código segue os princípios de Clean Code, aplicados de forma pragmática a um projeto pequeno: clareza primeiro, sem abstração antes da hora.

**Nomes**
- Nomes revelam intenção, em inglês, sem abreviações obscuras: `monthlyExpenseTotal`, não `tot2`.
- Funções são verbos (`calculateInvoiceMonth`), booleanos são perguntas (`isOverdue`, `hasPendingChanges`).
- Termos do domínio iguais aos das specs (glossário abaixo), em todo o código.

**Funções**
- Fazem uma coisa só, num único nível de abstração. Como referência, até ~30 linhas e no máximo 3 parâmetros (acima disso, um objeto nomeado).
- Sem parâmetro booleano que muda o comportamento (`save(x, true)`): crie duas funções ou use um objeto com nome.
- Retorno antecipado em vez de `if` aninhado; sem efeitos colaterais escondidos.
- Regra de negócio em funções puras (`src/shared`, `services/`), fáceis de testar e de mutar.

**Estrutura**
- Responsabilidade única por módulo/componente. Componentes de tela orquestram; lógica vai para hooks e funções puras.
- Dependências apontam para dentro: `features` → `lib`/`shared`; `shared` não importa de `client` nem de `worker`.
- Sem números ou textos mágicos: constantes nomeadas (`SYNC_BATCH_SIZE = 10`), textos da UI em `i18n/`.
- DRY com bom senso: extraia na terceira repetição, não na primeira.

**Comentários e código morto**
- **Toda função leva um comentário curto dizendo o que ela faz** (decisão do dono, exceção consciente ao Clean Code). Quando a razão não for óbvia, o comentário diz também o "porquê" (decisão, limite do plano grátis, ID do requisito). Nada de comentário que só repete o nome da função: explique o propósito, as entradas e o resultado esperado.
  - Vale para toda função declarada, método e componente React, exportados ou não, em `src/` e `scripts/`. Formato JSDoc (`/** ... */`), que aparece no hover do editor.
  - Dispensados: callbacks inline (`items.map((item) => ...)`), testes e arquivos gerados.
  - Fiscalizado pelo lint (`jsdoc/require-jsdoc`).
- Sem código comentado, `console.log` esquecido ou funções não usadas (o lint e a mutação ajudam a achar). No Worker, log só via `logEvent` (ver Dados sensíveis).

**Erros**
- Erros esperados (validação, rede, 401/426) são tratados explicitamente e com mensagem útil; nunca engolidos em `catch` vazio.
- Tipos em vez de `null` mágico: `Result`/união discriminada onde o erro faz parte do fluxo.

**Como é verificado**
- ESLint (D-01) com regras de complexidade cognitiva (`sonarjs`), sem variáveis/imports não usados, sem `any`, sem `console`, e `jsdoc/require-jsdoc` para o comentário obrigatório em funções.
- Limite de dependências entre camadas checado no lint (imports proibidos).
- Regras de segurança no lint (SEG-01, SEG-03): proibido `sql.raw`, SQL montado com template string ou concatenação, `dangerouslySetInnerHTML`, `innerHTML`, `eval` e `new Function`.
- Mutação e test first já forçam funções pequenas e testáveis.
- Refatorar faz parte do ciclo vermelho → verde → **refatorar**: o PR não está pronto se o passo de refatoração foi pulado.

### Glossário (nomes no código)
| Domínio (pt-BR) | Código |
|---|---|
| lar | `household` |
| membro | `member` |
| conta (bancária) | `account` |
| lançamento | `transaction` |
| despesa / receita / transferência / ajuste | `expense` / `income` / `transfer` / `adjustment` |
| cartão / fatura / parcela | `creditCard` / `invoice` / `installment` |
| previsto / recorrente | `planned` / `recurringRule` |
| etiqueta | `tag` |
| lista de compras / item | `shoppingList` / `shoppingItem` |
| afazer / conclusão | `chore` / `choreCompletion` |

## Git
- Branch `main` protegida; trabalho em `feat/...`, `fix/...`, `docs/...`.
- Conventional Commits: `feat(finances): add monthly dashboard`.
- **Muitos commits, poucos PRs** (regra obrigatória):
  - Commits pequenos, atômicos e frequentes; cada comportamento novo tem o commit do teste antes ou junto do código.
  - Um PR por entrega relevante (um bloco do roadmap), não por ajuste. PR aberto como **rascunho** e marcado como pronto só quando a entrega estiver completa.
  - Não abrir PR separado para correção pequena de algo ainda em andamento: vira commit no PR aberto.
  - Merge por *squash* não é usado: o histórico de commits mostra o test first. Usar *rebase merge*.
- PR cita os IDs de requisito cobertos (`FIN-01..05`).
- Hooks locais (lefthook): `pre-commit` roda lint + format nos arquivos alterados; `pre-push` roda typecheck e testes relacionados. Rápidos, para pegar erro antes de gastar CI.

## Testes e CI/CD
Ver `12-qualidade-e-testes.md` (test first, pirâmide de testes, testes de mutação, pipeline de CI/CD).
- Testes ficam junto do código (`*.test.ts`); e2e em `tests/e2e/`.
- Nome do teste cita o ID do requisito: `it('COMP-03: move item comprado para o fim', ...)`.
- Segredos do CI: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (deploy), `APP_*` e `PROD_URL` no ambiente protegido `production` (só a `main` acessa). `PERSONAL_DATA_DENYLIST` como secret **do repositório**, para a checagem rodar também nos PRs. Workflows de PRs de fork não recebem segredos.

## Dados sensíveis (regra inegociável)
Dados sensíveis ou pessoais **nunca vazam, de jeito nenhum**. O repositório é público, os logs do GitHub Actions de um repositório público podem ser lidos por qualquer pessoa, e tudo o que foi publicado deve ser tratado como copiado para sempre.

**O que conta como sensível:** nomes reais, e-mails, telefone, cidade/endereço, o domínio e o subdomínio do app, o nome e as cores reais do app, valores e lançamentos reais, nomes de bancos/cartões reais, senhas (inclusive temporárias), tokens, cookies, ids de sessão, arquivos de backup exportados.

**Exceção decidida pelo dono (2026-12-19):** o logo do app (o gato, `assets/app-icon-source.jpeg`) e os ícones gerados a partir dele, com o verde-azulado do fundo, ficam públicos no repositório. Vale só para o logo e os ícones; nome, domínio e demais cores continuam sob a regra.

**Onde pode ficar:** só em `.env.dev`/`.env.prod` locais (fora do git), nos **Secrets** do GitHub (mascarados no log; nunca em Variables, que aparecem no log), no painel da Cloudflare, no D1 de produção e nos aparelhos dos membros.

**Onde nunca pode aparecer:**
- Código, docs, testes, seeds, fixtures, nomes de arquivo, nomes de tema, comentários.
- Commits e metadados do git: o e-mail do autor do commit é público; usar o e-mail `noreply` do GitHub (`git config user.email <id>+<usuario>@users.noreply.github.com`). Mensagens de commit, nomes de branch, PRs, issues, revisões.
- Logs do CI: nunca `echo` de Secrets ou de valores derivados deles; nada de `set -x` em passos que usam segredos; a saída do `wrangler deploy` e do smoke test não imprime a URL de produção (ver `12-qualidade-e-testes.md`).
- Logs do Worker (`console.*`, observabilidade da Cloudflare): só código do erro, rota e um id de requisição. Nunca corpo da requisição, e-mail, valores, descrição de lançamento, cookie ou cabeçalho `Authorization`.
- Respostas de erro da API: mensagem genérica e `code`; sem stack trace, SQL ou dados de outro registro.
- Artefatos de teste (screenshots, traces e vídeos do Playwright, relatório do Stryker): gerados só com dados fictícios.
- Floorplan, `docs/temp/` copiado para o código, ferramentas de terceiros (sites de "formatar JSON", pastebins, serviços de IA externos).

**Como é verificado:** gitleaks + `PERSONAL_DATA_DENYLIST` no hook `pre-commit` (obrigatório; nunca usar `--no-verify`) e no CI; no Worker, o lint proíbe `console.*` fora de uma única função `logEvent({ code, route, requestId })`, que pelo tipo não aceita outros campos; revisão do PR olhando também o log do workflow.

**Se algo vazar:** tratar como público para sempre (apagar o commit não basta). Trocar imediatamente o que for trocável (senha, token, sessão, subdomínio), avisar o dono e registrar o ocorrido sem repetir o dado vazado.
