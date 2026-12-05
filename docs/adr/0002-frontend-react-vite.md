# ADR-0002 — Front-end: React + Vite + TypeScript

**Status:** Aceita

## Contexto
SPA mobile-first, offline, desenvolvida majoritariamente com Claude Code. Sem necessidade de SSR/SEO (app privado atrás de login).

## Decisão
React 19 + Vite + TypeScript, React Router (modo SPA), Tailwind CSS, `vite-plugin-pwa`, Dexie (`useLiveQuery`), Zod.

## Alternativas
- **SvelteKit:** bundle menor e ótima DX; ecossistema menor e menos exemplos de PWA local-first.
- **Vue + Vite:** equivalente; sem vantagem clara para o caso.
- **Next.js / React Router framework mode:** SSR desnecessário e mais atrito no Workers.

## Consequências
- Maior ecossistema e melhor suporte do Claude Code.
- Precisa atenção ao tamanho do bundle (RNF-02): lazy loading por feature.
