# 14 — Backup e restauração

Abordagem simples, sem custo e sem automação extra: **exportação manual pelo app** + **Time Travel do D1**.

## Camadas
| Camada | Como | Cobre |
|---|---|---|
| 1. Exportação manual | Botão em Configurações → "Exportar dados" (JSON e CSV). O dono guarda o arquivo onde quiser | Perda da conta Cloudflare, erro descoberto tarde, histórico longo |
| 2. Time Travel do D1 | Automático na Cloudflare, grátis | Voltar o banco a qualquer minuto dos **últimos 7 dias** (ex.: migration errada) |
| 3. Dados nos celulares | IndexedDB de cada aparelho | Só reduz impacto; **não é backup** |

## Exportação (requisito GER-05)
- Em Configurações, "Exportar dados" oferece:
  - **JSON completo** (backup restaurável): todas as tabelas do lar, incluindo excluídos (soft delete; o banco local guarda os registros excluídos justamente para isso), com `exportedAt`, versão do app e versão do formato (`schemaVersion`). Inclui o lar e os membros (id, e-mail, nome, cor, tema, vindos de `/api/me`). **Não contém senhas nem sessões**: na restauração, as contas são recriadas com os mesmos ids e senha temporária.
  - **CSV** (para abrir em planilha): um arquivo por tipo (lançamentos, contas, cartões, categorias...) dentro de um `.zip`. Não serve para restaurar.
- Gerado **no próprio celular** a partir do banco local (zero leituras no D1). Antes de gerar, o app sincroniza; se houver pendências ou estiver offline, avisa e não exporta, para o arquivo não ficar incompleto.
- Nome do arquivo genérico com data (`backup-AAAA-MM-DD.json`). O app avisa que o arquivo contém dados financeiros e deve ser guardado em local seguro.
- Lembrete discreto em Configurações (o Início ainda não existe; entra com ele) quando a última exportação **neste aparelho** tiver mais de 30 dias ou nunca tiver acontecido. A data fica no `meta` do Dexie (`lastExportAt`).
- Implementação: `src/shared/backup-format.ts` (formato, colunas de cada tabela derivadas de `SYNC_TABLES`, validação e contagens), `backup-csv.ts`, `csv.ts` (células que começariam como fórmula levam um apóstrofo, SEG-03) e `zip.ts` (zip sem compressão, sem dependência). O cliente monta o arquivo em `src/client/features/backup/collect-backup.ts`: sincroniza, recusa se restar algo na `outbox` ou se o sync não terminou "Sincronizado", e valida o arquivo com o mesmo `parseBackup` da restauração antes de entregá-lo.
- **Arquivos antigos continuam válidos:** uma tabela criada depois dos primeiros backups pode faltar no arquivo e é restaurada vazia (`TABLES_ADDED_LATER` em `backup-format.ts`: toda tabela nova entra ali). Faltar uma das tabelas originais, ou a contagem não bater, continua sendo erro. Uma coluna criada depois também pode faltar e entra com o valor de `COLUMNS_ADDED_LATER` (ex.: as colunas de parcela, nulas).
- **Limite conhecido:** um app ainda não atualizado exporta só as colunas que conhece. O arquivo é aceito, e o que faltava volta com o valor padrão (ex.: parcelas voltariam como compras avulsas). Atualize o app no aparelho antes de exportar.
- O CSV é um arquivo por tabela com todas as colunas, em `.zip` (`backup-AAAA-MM-DD.zip`).

## Restauração
- **Até 7 dias:** Time Travel (`wrangler d1 time-travel restore`).
- **Mais antigo:** `scripts/restore-from-json.ts <arquivo>` (rodado pelo dono) recria os dados num banco D1 novo, recria as contas com senha temporária, valida as contagens, mantém os `server_seq` do arquivo com o contador no maior deles (ver `04-modelo-de-dados.md` › Época do banco) e gera uma época nova; depois o Worker é apontado para ele.
- Toda restauração troca a **época do banco** para os aparelhos baixarem tudo de novo (ver `04-modelo-de-dados.md`). Passo a passo em [`runbooks/restaurar-backup.md`](runbooks/restaurar-backup.md).
- `restore-from-json` só **insere**: num banco que já tem dados a restauração falha em vez de misturar. Texto vira literal SQL escapado (quebras de linha viram `char(10)`/`char(13)` para cada instrução ficar numa linha), nomes de colunas vêm só da lista fixa, e o arquivo com NUL no texto é recusado (SEG-01). Ao final o script confere as contagens no banco. `--db <nome>` escolhe o banco; **o wrangler só encontra bancos listados no `wrangler.jsonc`**, então para um banco novo inclua-o ali localmente (sem commitar) antes de rodar. Ensaie primeiro sem `--remote`.
- **Limite conhecido:** o backup não carrega o estado "desativada" das contas (`/api/me` não o expõe), então a restauração recria todos os membros ativos. Depois de restaurar, rode `disable-user` para quem estava desativado.
- **Teste obrigatório (ida e volta):** exportar → restaurar num D1 local vazio → os dados são idênticos. Roda no CI sempre que o modelo de dados muda.

## Antes de toda migration em produção
O `deploy.yml` grava no log o bookmark atual do Time Travel antes de aplicar migrations, para poder voltar exatamente ao estado anterior.
