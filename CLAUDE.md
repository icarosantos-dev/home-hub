# CLAUDE.md — Home Hub

PWA privado para os membros de um lar gerenciarem **finanças** (prioridade), **lista de compras** e **afazeres**. Mobile-first, instalável, offline. Cloudflare Workers + D1, plano gratuito.
Detalhes ficam em `docs/` (índice em `docs/README.md`). Este arquivo tem só as regras e onde procurar.

## Antes de começar qualquer tarefa
1. Veja a fase atual em `docs/09-roadmap.md` e faça só o que ela pede. **Se algum item da fase 0 estiver aberto, não escreva código: lembre o dono e trate esse item primeiro.**
2. Leia apenas os docs que a tarefa toca (a tabela abaixo diz quais).
3. Escreva o teste primeiro.

## Regras inegociáveis
1. **Fase atual.** Nada de fases futuras sem pedido explícito. Se o código precisar divergir das specs, atualize o doc no mesmo PR; decisão de arquitetura nova vira ADR.
2. **Custo zero.** Tudo no plano gratuito (Cloudflare e GitHub). Respeite os limites de `docs/03-arquitetura.md` (ex.: máx. 50 consultas D1 por requisição).
3. **Dados sensíveis e pessoais nunca vazam, de jeito nenhum.** Nenhum nome real, e-mail, cidade, domínio, valor real, senha, token ou segredo pode aparecer em lugar público ou de terceiros: código, docs, testes, seeds, fixtures, commits (inclusive o e-mail do autor), branches, PRs, issues, **logs do CI e do Worker, mensagens de erro**, screenshots, traces e relatórios de teste. Use "Membro A", `membro-a@example.com`. Nome, cores e domínio do app só em `.env.*` locais e nos **Secrets** do GitHub (nunca Variables: o log do Actions é público); domínio no painel da Cloudflare. Na dúvida, não publique: pergunte ao dono. Regras completas em `docs/10-convencoes.md` › Dados sensíveis.
4. **Test first.** Teste citando o ID do requisito → ver falhar → implementar. Bug começa com teste que o reproduz. Nunca pule, enfraqueça ou apague teste, nem desative mutante sem motivo escrito. Mutação só em `src/shared`, rodada ao fechar cada fase (`docs/12-qualidade-e-testes.md`).
5. **Muitos commits, poucos PRs.** Commits pequenos (teste antes ou junto do código); um PR por bloco do roadmap, em rascunho até estar completo; CI só no PR pronto. Rebase merge, sem squash. Só o pipeline publica em produção.
6. **Dados e dinheiro.** Valores em centavos inteiros; datas de calendário `YYYY-MM-DD`; regras de negócio como funções puras em `src/shared` ou `services/`. Todo registro sincronizável segue `docs/04-modelo-de-dados.md` (UUID do cliente, `server_seq`, soft delete).
7. **Segurança e resistência a ataques.** Resistir a ataques comuns (injeção de SQL, XSS, CSRF, força bruta, DDoS, dependências comprometidas) é requisito do sistema: SEG-01..12 em `docs/02-requisitos.md`, defesas em `docs/07-autenticacao-e-seguranca.md`. Só consultas parametrizadas; nunca HTML a partir de texto do usuário; toda entrada validada e limitada. Toda rota (exceto login e health) exige sessão e filtra pelo `household_id` da sessão; nunca confie no do cliente. Toda escrita do sync confere, no próprio SQL, que o registro e os ids referenciados são do mesmo lar. Contas só por script do dono.
8. **Nunca perder dados.** Nada apaga a `outbox` com pendências (nem logout, nem sessão expirada, nem atualização do app). Migrations só adicionam (nunca renomear ou apagar coluna/tabela). Exportação JSON e restauração testadas antes de dados reais; registre o bookmark do Time Travel antes de toda migration (`docs/14-backup.md`).
9. **Integrações visíveis.** Rotas da API e chamadas do cliente sempre com caminhos literais (para o Floorplan conseguir mapear). O mapa é atualizado ao fechar cada fase (`docs/13-mapa-de-integracoes-floorplan.md`).
10. **Clean code.** Nomes que revelam intenção (glossário), funções pequenas com uma responsabilidade, sem números mágicos, sem código morto, erros tratados explicitamente, refatorar depois do verde. **Exceção pedida pelo dono (contraria um pouco o Clean Code):** toda função, método e componente leva um comentário JSDoc curto explicando o que faz (e o porquê, quando não for óbvio); dispensados callbacks inline, testes e gerados (`docs/10-convencoes.md`). Detalhes e glossário em `docs/10-convencoes.md`.
11. **`docs/temp/`** é referência temporária: pode ler quando a tarefa pedir; nunca commitar, importar no código ou copiar dados pessoais; não apagar sem o dono pedir.

## Onde procurar
| Assunto | Doc |
|---|---|
| O que o app faz, requisitos com IDs | `01-visao-geral.md`, `02-requisitos.md` |
| Arquitetura, limites do plano grátis, ambientes | `03-arquitetura.md` |
| Tabelas, saldo/ajuste, fatura, previstos | `04-modelo-de-dados.md` |
| API e contrato do sync | `05-api.md`, `06-pwa-offline.md` |
| Auth, segurança, CSP, resistência a ataques | `07-autenticacao-e-seguranca.md`, `runbooks/site-sob-ataque.md` |
| Temas, telas, ícones | `08-temas-e-ui.md` |
| Fases, riscos, decisões em aberto | `09-roadmap.md` |
| Clean code, glossário, git, hooks, dados sensíveis | `10-convencoes.md` |
| Testes, mutação, CI/CD, teste no celular, higiene de logs | `12-qualidade-e-testes.md` |
| Floorplan, backup, configuração local | `13-mapa-de-integracoes-floorplan.md`, `14-backup.md`, `15-configuracao-local.md` |

## Stack
React + TS + Vite + Tailwind + vite-plugin-pwa + Dexie · Workers + Hono + Drizzle + Zod · D1 · Vitest, Testing Library, Playwright, StrykerJS · GitHub Actions · pnpm. Código e commits em inglês; UI e docs em pt-BR; Conventional Commits.

## Comandos (os de mutação, E2E e migration chegam na fase 1b)
```
pnpm dev | pnpm test | pnpm test:mutation | pnpm test:e2e
pnpm lint | pnpm typecheck | pnpm check:docs
pnpm db:migrate:local | pnpm dev:phone
```

## Definição de pronto
Teste escrito antes e verde · código refatorado (clean code) · testes SEG da superfície tocada · CI verde · nenhum dado pessoal em código, commits ou logs · funciona em 360 px · funciona offline conforme a fase · docs atualizados e `pnpm check:docs` passando. Ao fechar a fase: mutação de `src/shared` acima da meta.
