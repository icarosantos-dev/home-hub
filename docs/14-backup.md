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
- Lembrete discreto em Configurações e no Início quando a última exportação **neste aparelho** tiver mais de 30 dias.

## Restauração
- **Até 7 dias:** Time Travel (`wrangler d1 time-travel restore`).
- **Mais antigo:** `scripts/restore-from-json.ts <arquivo>` (rodado pelo dono) recria os dados num banco D1 novo, recria as contas com senha temporária, valida as contagens, mantém os `server_seq` do arquivo com o contador no maior deles (ver `04-modelo-de-dados.md` › Época do banco) e gera uma época nova; depois o Worker é apontado para ele.
- Toda restauração troca a **época do banco** para os aparelhos baixarem tudo de novo (ver `04-modelo-de-dados.md`). Passo a passo em [`runbooks/restaurar-backup.md`](runbooks/restaurar-backup.md).
- **Teste obrigatório (ida e volta):** exportar → restaurar num D1 local vazio → os dados são idênticos. Roda no CI sempre que o modelo de dados muda.

## Antes de toda migration em produção
O `deploy.yml` grava no log o bookmark atual do Time Travel antes de aplicar migrations, para poder voltar exatamente ao estado anterior.
