# 03 — Arquitetura

## Visão
```
 Celular / Desktop (PWA)
 ┌───────────────────────────────┐
 │ React SPA                     │
 │  ├─ UI (features/*)           │
 │  ├─ Dexie (IndexedDB) ◄──────┐│  leitura sempre local
 │  ├─ Outbox (fila de mutações)││
 │  └─ Service Worker (Workbox) ││  cache do app shell
 └──────────────┬───────────────┘│
                │ HTTPS (cookie de sessão)
 ┌──────────────▼────────────────┐
 │ Cloudflare Worker             │
 │  ├─ Static assets (SPA)       │
 │  └─ /api/* → Hono             │
 │       ├─ auth middleware      │
 │       ├─ rotas por módulo     │
 │       └─ Drizzle ORM          │
 └──────────────┬────────────────┘
                │ binding
         ┌──────▼──────┐
         │ Cloudflare  │
         │ D1 (SQLite) │
         └─────────────┘
```
Um único Worker serve os arquivos estáticos e a API (mesma origem, sem CORS). Ver [ADR-0001](adr/0001-hospedagem-cloudflare-workers.md).

Mapa interativo e detalhado das integrações: Floorplan (ver `13-mapa-de-integracoes-floorplan.md`).

## Fluxo de dados
- **Leitura:** a UI lê do IndexedDB (Dexie, `useLiveQuery`). Um processo de sync busca mudanças do servidor (`GET /api/sync?since=`) ao abrir o app, ao voltar o foco e ao puxar a tela para baixo. Sem atualização periódica (COMP-10).
- **Escrita:** a UI grava no IndexedDB e enfileira uma mutação na outbox. O sync envia a fila (`POST /api/sync`) quando há rede.
- O sync local-first nasce completo na fase 2 (lista de compras) e é usado por todos os módulos seguintes. Ver `06-pwa-offline.md`.

## Camadas do Worker
- `routes/` — validação (Zod de `src/shared`) e HTTP apenas.
- `services/` — regras de negócio (ex.: gerar próxima ocorrência de tarefa).
- `db/` — schema Drizzle e queries.
- `middleware/` — sessão, household scoping, erros (resposta genérica, log sem dados pessoais), rate limit do login.
- Sem Cron Trigger por enquanto: previstos recorrentes são gerados no cliente com ids determinísticos (ver `04-modelo-de-dados.md`). Cron fica disponível se um dia for necessário.

## Orçamento do plano gratuito
| Recurso | Limite grátis | Uso estimado (2 pessoas) |
|---|---|---|
| Workers requests | 100 mil/dia | < 2 mil/dia |
| D1 linhas lidas | 5 milhões/dia | < 50 mil/dia (sync incremental) |
| D1 linhas escritas | 100 mil/dia | < 1 mil/dia |
| D1 armazenamento | 5 GB total (500 MB por banco) | < 50 MB em anos |
| Cron Triggers | incluído | não usado por enquanto |
| D1 consultas por requisição | 50 | cada `db.batch()` conta 1; sync com lotes de 10 mutações ≈ 10 consultas (≈ 20 no pior caso, lote que falha no banco); teste falha acima de 40 |
| D1 bancos por conta | 10 | 1 (produção) |

Desde set/2026 a Cloudflare bloqueia (em vez de cobrar) ao estourar o limite diário do D1; o Worker também para de responder ao passar de 100 mil requisições no dia (volta à meia-noite UTC). Um ataque poderia usar isso para tirar o app do ar, por isso as defesas de `07-autenticacao-e-seguranca.md` › Resistência a ataques (proteção DDoS, rate limiting no WAF, nada de D1 sem sessão) e o funcionamento offline (SEG-08). Arquivos estáticos são gratuitos, ilimitados e não executam o Worker. Regras para não chegar perto:
- Sync sempre incremental por `server_seq`; nunca "baixar tudo" a cada abertura.
- Índices em `(household_id, server_seq)` em todas as tabelas sincronizadas.
- Agregações do painel calculadas no cliente a partir dos dados locais.

## Ambientes
| Ambiente | Onde roda | Banco | Para quê |
|---|---|---|---|
| **local** | `pnpm dev` (wrangler, simula Workers e D1 na máquina) | D1 local em `.wrangler/` | desenvolvimento e testes automáticos; sem custo nem uso da conta |
| **celular (teste)** | `pnpm dev:phone`: o mesmo ambiente local, exposto por um túnel HTTPS temporário | D1 local, só dados fictícios | testar no celular de verdade: instalação, offline, tema |
| **produção** | Worker `home-hub` | D1 `home-hub` | uso real |

Domínio: produção usa um **subdomínio** de um domínio já gerenciado na Cloudflare, ligado ao Worker como *Custom Domain* (certificado HTTPS e DNS automáticos, sem custo). O domínio é configurado uma vez no painel da Cloudflare, não no repositório. O endereço `*.workers.dev` é desativado com `"workers_dev": false` no `wrangler.jsonc` (senão cada deploy o reativa), para existir uma única origem (cookies e checagem de `Origin`, que compara o `Origin` da requisição com o host dela, sem precisar saber o domínio).

Teste no celular sem ambiente extra: `pnpm dev:phone` sobe o `pnpm dev` e abre um **Cloudflare Quick Tunnel** (`cloudflared tunnel --url http://localhost:<porta>`), que gera um endereço HTTPS temporário (`*.trycloudflare.com`). Grátis, sem conta, sem Worker nem banco extra; o endereço some quando o comando é encerrado. Como PWA e service worker exigem HTTPS, é assim que se testa instalação e offline no aparelho. Limitações aceitas: o computador precisa estar ligado durante o teste, e o app instalado pelo túnel é descartável (cada túnel tem endereço novo). Não usar o túnel com dados reais. Proteção recomendada: o `dev:phone` passa `--allowed-mail` com o e-mail de `DEV_TUNNEL_ALLOWED_MAIL` (`.env.dev`), e só quem receber o código nesse e-mail abre o endereço (exige `cloudflared` 2026.9.2+). Uso pretendido pela Cloudflare: teste e desenvolvimento, sem garantia de disponibilidade.
