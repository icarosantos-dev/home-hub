# scripts

Scripts de operação, rodados só pelo dono do projeto (exigem login na conta Cloudflare via wrangler):
- `create-user` — `pnpm create-user --email <e-mail> --name <nome> (--new-household | --household <id>) [--remote]`. Cria household (se preciso, com a linha do `sync_counter`) e usuário com senha temporária, mostrada uma única vez. Sem `--remote` age no banco local. Dados passados por argumento, nunca gravados no repositório.
- `disable-user` — `pnpm disable-user --email <e-mail> [--remote]`. Desativa uma conta e encerra suas sessões.
- `check-docs` — consistência da documentação (ver docs/12-qualidade-e-testes.md).
- `seed-dev` — dados fictícios para desenvolvimento local.
- `new-epoch` — troca a época do banco depois de uma restauração (os aparelhos baixam tudo de novo).
- `restore-from-json` — recria os dados a partir de um arquivo exportado pelo app (ver docs/14-backup.md).
