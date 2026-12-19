# 11 — Estrutura de diretórios

```
home-hub/
├── CLAUDE.md                    # guia para o Claude Code
├── README.md
├── docs/                        # especificações (este diretório)
│   ├── adr/                     # decisões de arquitetura
│   └── temp/                    # referências temporárias, fora do git (só o README é versionado)
├── .github/
│   └── workflows/               # CI e deploy (fase 1a)
├── assets/                      # app-icon-source.jpeg: logo de origem dos ícones (pnpm exec tsx scripts/generate-icons.ts)
├── public/                      # ícones, manifest, favicon; _headers (CSP e cabeçalhos) gerado no build
│   └── icons/
├── migrations/                  # SQL do D1, numerado, gerado pelo drizzle-kit
├── scripts/                     # create-user, disable-user, seed-dev, restore-from-json, new-epoch, check-docs
├── src/
│   ├── client/                  # SPA React (PWA)
│   │   ├── main.tsx             # entrada
│   │   ├── app/                 # rotas, layout, providers, navegação
│   │   ├── components/
│   │   │   └── ui/              # botões, inputs, sheet, lista... genéricos
│   │   ├── features/
│   │   │   ├── auth/            # login, troca de senha
│   │   │   ├── home/            # tela Início
│   │   │   ├── finances/        # lançamentos, categorias, painel
│   │   │   ├── shopping/        # listas e itens
│   │   │   ├── chores/          # afazeres
│   │   │   └── settings/        # perfil, tema, instalar app
│   │   ├── lib/
│   │   │   ├── api/             # cliente HTTP tipado
│   │   │   ├── db/              # Dexie: schema local
│   │   │   └── sync/            # outbox + SyncManager
│   │   ├── theme/               # tokens, paletas, aplicação do tema
│   │   ├── i18n/                # strings pt-BR
│   │   └── sw.ts                # service worker (injectManifest)
│   ├── worker/                  # Cloudflare Worker (API)
│   │   ├── index.ts             # app Hono, monta rotas e serve assets
│   │   ├── routes/              # auth, me, sync, health (sem rotas por recurso; ver 05-api.md)
│   │   ├── middleware/          # session, errors, security headers, rate limit
│   │   ├── services/            # regras de negócio
│   │   └── db/                  # schema Drizzle + helpers
│   └── shared/                  # usado por client e worker
│       ├── schemas/             # Zod
│       ├── types/
│       ├── money.ts             # centavos <-> BRL
│       ├── date.ts              # datas de calendário e fuso
│       ├── recurrence.ts        # próxima ocorrência (afazeres e previstos)
│       ├── invoice.ts           # regra de fatura e parcelas
│       ├── shopping.ts          # nome normalizado, sugestões, frequentes, repetidos
│       └── balances.ts          # saldos, totais do mês e previsão
├── tests/
│   ├── e2e/                     # Playwright
│   └── fixtures/                # dados fictícios + attack-payloads.ts (testes SEG)
├── index.html
├── package.json                 # (fase 1a)
├── vite.config.ts               # (fase 1a)
├── wrangler.jsonc               # (fase 1a) nomes genéricos; versionado
├── .env.dev.example / .env.prod.example  # modelos versionados
├── .env.dev / .env.prod         # seus valores, fora do git
├── lefthook.yml                 # hooks locais (fase 1a)
├── drizzle.config.ts            # (fase 1a)
└── tsconfig.json                # (fase 1a)
```

Por que um só pacote (não monorepo): é um app pequeno, um único deploy; `src/shared` resolve o compartilhamento sem a complexidade de workspaces.
