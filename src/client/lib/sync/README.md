# src/client/lib/sync

Sync do cliente (ver `docs/06-pwa-offline.md`):
- `sync-engine.ts`: uma rodada (enviar a `outbox` em lotes, depois baixar as mudanças; época, 409, 401, 426).
- `sync-manager.ts`: quando sincronizar (abrir, `online`, foco, 1 s após mudança, fim da janela do "desfazer"), backoff, envio um a um e status.
- `app-sync.ts`: o gerenciador único do app.
