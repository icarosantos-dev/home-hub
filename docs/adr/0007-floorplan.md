# ADR-0007 — Floorplan para visualizar integrações

**Status:** Aceita

## Contexto
O código será escrito em boa parte por IA. É preciso entender rapidamente como telas, API, sync e banco se conectam sem ler todo o código.

## Decisão
Usar o plugin Floorplan no Claude Code para gerar e manter um mapa interativo das integrações, atualizado ao fechar cada fase do roadmap ou quando o dono quiser. Detalhes em `13-mapa-de-integracoes-floorplan.md`.

## Alternativas
- Diagramas Mermaid manuais em `docs/`: versionados, mas ficam desatualizados.
- Só o diagrama ASCII de `03-arquitetura.md`: bom para visão geral, insuficiente para rotas e chamadas.

## Consequências
- Dependência de um plugin de terceiros (MIT, roda local, sem chave de API).
- Mapa não é versionado; `03-arquitetura.md` continua sendo a referência escrita.
- Suporte a Hono precisa ser validado na fase 1b (risco R-02).
