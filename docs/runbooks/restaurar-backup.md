# Runbook — Restaurar backup

> Restaure primeiro num banco **novo**, valide e só depois troque. Nunca sobrescreva a produção sem uma cópia do estado atual.

## A. Erro recente (até 7 dias) — Time Travel
1. Descobrir o momento anterior ao problema (o log do deploy guarda o bookmark antes de migrations).
2. `wrangler d1 time-travel info <banco> --timestamp <ISO>`
3. Exportar o estado atual por segurança: `wrangler d1 export <banco> --remote --output antes-da-restauracao.sql` (guardar fora do repositório).
4. `wrangler d1 time-travel restore <banco> --bookmark <bookmark>`
5. **Gerar nova época:** `pnpm tsx scripts/new-epoch.ts --db <banco>` (sem isso os aparelhos ficam dessincronizados).
6. Abrir o app nos celulares e sincronizar; conferir saldos.

## B. A partir de um arquivo exportado (JSON)
1. `wrangler d1 create <banco>-restore`
2. Aplicar as migrations no banco novo: `wrangler d1 migrations apply <banco>-restore --remote`
3. `pnpm tsx scripts/restore-from-json.ts --db <banco>-restore --file backup-AAAA-MM-DD.json`. O script confere `schemaVersion` e as contagens, mantém os `server_seq` do arquivo, grava o contador com o maior deles, gera uma época nova e recria as contas de usuário com os mesmos ids e **senha temporária** (o arquivo exportado não contém senhas). Anote as senhas temporárias que ele mostra.
4. Trocar o `database_id` em `wrangler.jsonc` para o banco restaurado (PR normal) e deixar o deploy publicar.
5. Nos celulares: abrir o app; ele detecta a época nova e baixa tudo de novo. Entrar com a senha temporária e definir uma nova.
6. Guardar o arquivo de volta em local seguro; não deixar cópia no repositório.

## Registro de ensaios
| Data | Cenário | Resultado |
|---|---|---|
| 2026-12-09 | Ida e volta automatizada (`src/worker/services/backup-roundtrip.test.ts`): exporta, apaga tudo, restaura num D1 vazio e compara as tabelas, incluindo excluídos, texto com aspas, quebras de linha e SQL | Passou. Ensaio manual com `wrangler` (local e remoto) ainda por fazer pelo dono |
