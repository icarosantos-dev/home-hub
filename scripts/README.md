# scripts

Scripts de operação, rodados só pelo dono do projeto (exigem login na conta Cloudflare via wrangler):
- `create-user` — cria household (se preciso, com a linha do `sync_counter`) e usuário com senha temporária. Dados passados por argumento, nunca gravados no repositório.
- `disable-user` — desativa uma conta e encerra suas sessões.
- `check-docs` — consistência da documentação (ver docs/12-qualidade-e-testes.md).
- `seed-dev` — dados fictícios para desenvolvimento local.
- `new-epoch` — troca a época do banco depois de uma restauração (os aparelhos baixam tudo de novo).
- `restore-from-json` — recria os dados a partir de um arquivo exportado pelo app (ver docs/14-backup.md).
