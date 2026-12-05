# ADR-0006 — Test first, CI/CD contínuo e testes de mutação

**Status:** Aceita

## Contexto
O projeto será escrito em grande parte com o Claude Code. Testes gerados junto com o código tendem a confirmar a implementação em vez de verificar o requisito, e cobertura alta não prova que os testes detectam erros.

## Decisão
- Test first (vermelho → verde → refatorar) para toda mudança de comportamento.
- StrykerJS (vitest-runner) com meta de mutation score (80%) só em `src/shared` (regras de dinheiro, datas e sync em funções puras), rodado manualmente ao fechar cada fase. Revisado em 2026-12-05: deixou de ser portão de PR, por ser peso demais para um app de 2 pessoas.
- CI/CD com GitHub Actions: nada chega a `main` nem a produção sem passar pelos portões; deploy automático com rollback.
Detalhes em `12-qualidade-e-testes.md`.

## Alternativas
- Só cobertura de linha: barata, mas aceita testes sem asserção útil.
- Mutação completa em todo PR: mais rigorosa, mas lenta.
- Mutação incremental como portão de PR em 4 pastas (decisão original): cara de manter e dependente do pool de Workers; trocada pela rodada por fase.

## Consequências
- Desenvolvimento um pouco mais lento por feature, compensado por menos regressões.
- A arquitetura precisa manter a regra de negócio em funções puras para a mutação ser rápida.
- Como o escopo é só `src/shared` em Node puro, não há dependência do pool de Workers.
