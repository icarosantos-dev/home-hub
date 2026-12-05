# ADR-0004 — Dados local-first com IndexedDB + outbox

**Status:** Aceita

## Contexto
Offline é requisito (mercado sem sinal). D1 tem limite diário de leituras/escritas.

## Decisão
A UI lê e escreve no IndexedDB (Dexie). Uma outbox envia mutações; o servidor devolve mudanças incrementais por um número sequencial (`server_seq`). Vale a edição mais recente feita pela pessoa (`client_updated_at`), por registro; só os campos enviados são gravados; exclusão é definitiva; restaurações trocam a época do banco. Detalhes em `06-pwa-offline.md` e `05-api.md`.

## Alternativas
- **Online-first com cache do SW:** mais simples, mas escrita offline fica frágil.
- **Libs de sync (Replicache, PowerSync, ElectricSQL, RxDB):** robustas, mas pagas, com servidor próprio, ou sem suporte direto a D1.
- **CRDT (Yjs/Automerge):** excesso para 2 usuários.

## Consequências
- Mais código no cliente, mas UI instantânea e poucas leituras no D1.
- Toda tabela precisa de `server_seq`, `updated_at`, `deleted_at` e UUID gerado no cliente.
- App e servidor precisam negociar versão do formato dos dados (`X-Client-Schema`), e migrations só adicionam (nunca renomeiam nem apagam).
