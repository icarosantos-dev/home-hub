# src/client/features/backup

Exportação de dados em Configurações (GER-05): `collect-backup.ts` monta o arquivo a partir do banco local só quando tudo está sincronizado; `ExportSection.tsx` oferece JSON (restaurável) e CSV em zip, com o lembrete de 30 dias. Formato e restauração: docs/14-backup.md.
