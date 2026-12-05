# .github/workflows

Criados na fase 1a, conforme docs/12-qualidade-e-testes.md:
- `ci.yml` — portões de qualidade em todo PR pronto (lint, typecheck, testes, build, e2e de fumaça, checagem de segredos e dados pessoais). Mutação não roda no CI (manual, ao fechar fase).
- `deploy.yml` — em `main`: migrations, deploy, smoke test e rollback automático. Valores de produção só via Secrets; o log não imprime URL nem valores (repositório público = log público).
