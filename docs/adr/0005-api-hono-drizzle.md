# ADR-0005 — API com Hono + Drizzle + Zod

**Status:** Aceita

## Decisão
- **Hono:** roteador leve feito para Workers, middleware simples, tipagem de bindings.
- **Drizzle ORM:** tipos a partir do schema, suporte nativo a D1, gera migrations SQL legíveis.
- **Zod:** validação compartilhada com o cliente (`src/shared/schemas`).

## Alternativas
- SQL puro com `env.DB.prepare`: zero dependência, mas sem tipagem do schema.
- Kysely: bom, mas migrations menos integradas ao D1.

## Consequências
- `drizzle-kit` gera as migrations; `wrangler d1 migrations apply` as aplica.
