# ADR-0001 — Hospedagem: Cloudflare Workers (static assets) + D1

**Status:** Aceita

## Contexto
Requisito: custo zero, sem servidor próprio, banco relacional. O plano era Cloudflare Pages + Pages Functions. Desde 2025 a Cloudflare está unificando Pages dentro de Workers: Workers agora servem arquivos estáticos e é o caminho recomendado para projetos novos; Pages continua funcionando, mas recursos novos (ex.: Cron Triggers, observabilidade) chegam primeiro ou só em Workers.

## Decisão
Um único Cloudflare Worker com **static assets** (SPA) + rotas `/api/*`, com binding para D1. Deploy via `wrangler deploy` no GitHub Actions.

## Alternativas
- **Pages + Functions:** igualmente grátis e bem documentado; porém Cron Triggers, se um dia forem necessários, exigiriam um Worker separado.
- **Supabase/Firebase:** mais prontos, mas fora da escolha de stack e com limites de inatividade no free.

## Consequências
- Mesma origem para app e API (sem CORS).
- Limites grátis: 100 mil requisições/dia; D1 5 M leituras e 100 mil escritas por dia, 5 GB. Bloqueio (não cobrança) ao estourar.
- Sem ambiente de preview: teste no celular via túnel HTTPS temporário do ambiente local (ver `03-arquitetura.md`).
