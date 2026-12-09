# 07 — Autenticação e segurança

## Modelo
- Autenticação própria e mínima (ver [ADR-0003](adr/0003-autenticacao-propria.md)): e-mail + senha, sessão em D1, cookie.
- **Acesso só para quem o dono autorizar.** Não há cadastro público, convite nem rota de criação de conta na API.
- Contas criadas apenas por `scripts/create-user.ts`, rodado pelo dono na própria máquina (executa SQL no D1 via `wrangler`, que exige login na conta Cloudflare). Ou seja: para criar uma conta é preciso ter acesso à conta Cloudflare do projeto.
- O script recebe e-mail e nome de exibição por argumento (nada fica gravado no repositório), gera senha temporária e marca `must_change_password = 1`.
  - Primeiro membro: `--new-household` cria o lar (nome genérico "Casa", fuso e moeda de `HOUSEHOLD_TIMEZONE`/`HOUSEHOLD_CURRENCY` do `.env.prod`) e mostra o id do lar.
  - Demais membros: `--household <id>` adiciona ao lar existente.
  - Cada membro recebe uma cor de identificação padrão diferente da dos outros (AUTH-04).
- `scripts/disable-user.ts` desativa a conta (`disabled_at`) e apaga suas sessões. Login de conta desativada é recusado.
- Login de e-mail inexistente e senha errada retornam a mesma resposta genérica **no mesmo tempo**: quando o e-mail não existe, o servidor calcula um PBKDF2 contra um hash fictício fixo, para a resposta não ser mais rápida (senão o tempo revelaria quem tem conta). Teste obrigatório.
  - **Invariante (não quebrar):** toda falha de login (e-mail inexistente, senha errada, conta desativada, conta bloqueada) faz as **mesmas leituras no D1** e o mesmo PBKDF2 antes de responder, e **nenhuma escrita** entra no caminho da resposta (a contagem da falha usa `defer`/`waitUntil`). Uma ida a mais ao D1 já revela, pelo tempo, quais e-mails têm conta. Guardado por `login.test.ts` (grupo "regression guard"); um teste que falhe aí não se ajusta, se corrige o código.

## Senhas
- PBKDF2-SHA-256 via WebCrypto (nativo no Workers), salt aleatório de 16 bytes, 100.000 iterações (máximo suportado no Workers). Guardar `iterations` para poder mudar no futuro.
- **Risco R-06 (limite de CPU):** o plano gratuito permite 10 ms de CPU por requisição, e a documentação não diz se o PBKDF2 conta. Medido em 2026-12-08: 100.000 iterações gastaram 16 a 17 ms de CPU e as chamadas terminaram sem erro (detalhes em `09-roadmap.md`). Se estourar: reduzir as iterações até caber (o valor fica em `PASSWORD_ITERATIONS`, e cada usuário guarda as suas), mantendo a senha mínima em 12 caracteres, e contar com o limite de tentativas por conta, que é o que segura força bruta online.
- Comparação em tempo constante.
- Senha mínima de 12 caracteres (compensa o limite de 100 mil iterações do Workers). Frase-senha é bem-vinda.

## Sessões
- Token aleatório de 32 bytes (base64url) no cookie `__Host-session`: `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=30 dias`, sem `Domain` (o prefixo `__Host-` obriga isso e prende o cookie a esta origem exata).
- No D1 guarda-se apenas o SHA-256 do token.
- Expiração deslizante: renovada quando faltar < 15 dias. `last_seen_at` é gravado **só nessa renovação**, nunca a cada requisição: uma escrita no D1 por chamada gastaria a cota diária de escritas e facilitaria esgotá-la (SEG-07). Na mesma renovação o Worker reenvia o `Set-Cookie` (mesmo token, mesmos atributos, `Max-Age` de 30 dias); sem isso o navegador apagaria o cookie 30 dias após o login, mesmo com a sessão renovada no banco (AUTH-02). Sem renovação, nenhum `Set-Cookie` é enviado.
- Rate limit do login em duas camadas:
  - **Por IP, fora do Worker:** a regra de rate limiting gratuita do WAF da Cloudflare (o plano Free tem **uma**, por IP, janela de 10 s), aplicada a todo `/api/*` (ver Resistência a ataques). Barra robôs antes de chegarem ao Worker e ao D1. Configurada uma vez no painel (passo da fase 1b).
  - **Por conta, no D1** (`login_attempts`, chave = hash do e-mail): 20 falhas / hora, qualquer IP. Só conta e-mails que existem em `users`, então e-mails aleatórios não geram escrita. Acima do limite, a resposta é a mesma mensagem genérica.
  - **Troca de senha**, mesma tabela com outra chave (hash de `password-change:` + id do membro, para que errar a senha atual nunca bloqueie o login): 10 falhas / hora por membro; a escrita só acontece em falha e o sucesso apaga a contagem.
  - Motivo: desde set/2026 o D1 é bloqueado ao estourar o limite diário de escritas; uma enxurrada de logins não pode tirar o app do ar.
- A cada login bem-sucedido, apagar sessões expiradas do usuário e janelas vencidas de `login_attempts` (sem Cron).

## Autorização
- Middleware carrega `user` e `household_id` da sessão; toda query filtra por `household_id`.
- Teste automatizado garantindo que um usuário de outro household não lê nem escreve nada (mesmo com um único lar em produção, o código deve estar correto).

## Proteções gerais
- Mutação só com `Content-Type: application/json` + checagem de `Origin` (CSRF).
- Headers: CSP restritiva (o script inline que aplica o tema antes da primeira pintura é liberado **por hash** SHA-256 gerado no build, nunca com `unsafe-inline`), `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`.
  - **Onde são definidos:** no Workers, `index.html` e os demais arquivos estáticos são servidos **sem rodar o código do Worker**, então cabeçalhos do Hono só valem para `/api/*`. Para a página, o build gera o arquivo `public/_headers` (recurso nativo de arquivos estáticos do Workers) com a CSP já com o hash. O Hono define os mesmos cabeçalhos nas respostas da API.
  - Teste de fumaça (E2E e pós-deploy): a resposta de `/` tem `Content-Security-Policy`. O `_headers` é gerado por `scripts/build/security-headers.ts` (CSP sem `unsafe-inline`: `style-src 'self'`, então componentes não podem usar o atributo `style`). O smoke test confere CSP, `nosniff`, `Referrer-Policy` e HSTS em `/` e em `/api/health`, só pelo nome do cabeçalho.
- Nenhum segredo no repositório (repo é **público**): usar `wrangler secret` e `.dev.vars` (no `.gitignore`).
- **Logs e erros sem dados sensíveis** (regra completa em `10-convencoes.md` › Dados sensíveis): o Worker registra só código do erro, rota e id de requisição; nunca corpo, e-mail, valores, cookie. Respostas de erro são genéricas, sem stack trace nem SQL.
- **Log público do GitHub Actions:** em repositório público qualquer pessoa lê os logs. Valores de produção (`APP_*`, `PROD_URL`) ficam em **Secrets** (mascarados), nunca em Variables; o deploy não imprime a URL publicada (ver `12-qualidade-e-testes.md`). O subdomínio continua descobrível por logs de Certificate Transparency, mas nunca fica ligado ao repositório.
- `database_id` do D1 no `wrangler.jsonc` não é segredo, mas sem a conta Cloudflare não dá acesso. O `account_id` da Cloudflare **não** vai no `wrangler.jsonc`: vem de `CLOUDFLARE_ACCOUNT_ID` nos Secrets do CI (e do login do `wrangler` na máquina do dono).
- Backups: ver `14-backup.md` (exportação manual + Time Travel). O arquivo exportado contém dados financeiros: o app avisa para guardá-lo em local seguro.

## Resistência a ataques (SEG-01..12)
Requisito do sistema (`02-requisitos.md` › Segurança). O app é pequeno, mas está na internet: robôs testam todo endereço público. O objetivo é **não sair do ar, não perder dados e não vazar nada**, usando só o que é gratuito.

| Ataque | O que poderia causar | Defesa | Onde |
|---|---|---|---|
| Injeção de SQL (SEG-01) | ler ou apagar dados | só consultas parametrizadas (Drizzle / `bind`); lint proíbe `sql.raw` e SQL montado com texto em `prepare`/`exec` (interpolação e concatenação; vale para o código do Worker, não para testes); testes com payloads clássicos | `worker/db`, `10-convencoes.md` |
| Entrada maliciosa ou gigante (SEG-02) | erro 500, banco cheio, CPU estourada | Zod estrito no servidor, tamanho máximo por campo, corpo ≤ 64 KB (`MAX_BODY_BYTES`, checado antes de ler o JSON), ≤ 10 mutações | middleware + `src/shared/schemas` |
| XSS (SEG-03) | roubar a sessão, agir como o usuário | React escapa texto; lint proíbe `dangerouslySetInnerHTML`, `innerHTML`/`outerHTML`, `insertAdjacentHTML`, `document.write`, `eval` e `new Function`; CSP com hash; cookie `HttpOnly` | cliente, `_headers` |
| CSRF e clickjacking (SEG-04) | outro site agir em nome do usuário | `Origin` = host, só JSON, `SameSite=Lax`, `frame-ancestors 'none'` | middleware, `_headers` |
| Força bruta / senhas vazadas (SEG-05) | entrar numa conta | WAF por IP + limite por conta no D1, tempo de resposta igual, senha ≥ 12 | ver Sessões acima |
| IDOR (SEG-06) | ver dados de outro lar | `household_id` da sessão em todo SQL, ids referenciados conferidos | `04-modelo-de-dados.md` |
| DDoS e inundação (SEG-07) | derrubar o site ou esgotar a cota diária (Workers 100 mil requisições/dia; D1 bloqueia ao estourar) | proteção DDoS automática da Cloudflare (camadas 3, 4 e 7, sem custo, todos os planos); Free Managed Ruleset do WAF; arquivos estáticos não executam o Worker e são gratuitos e ilimitados; **regra de rate limiting do WAF em `/api/*`** (ex.: mais de 30 requisições em 10 s por IP → bloqueio de 10 s); requisição sem cookie recusada sem consultar o D1; `/api/health` sem banco | painel da Cloudflare + middleware |
| Servidor indisponível (SEG-08) | ninguém consegue usar o app | local-first: o app abre e registra offline, a fila espera; 429/5xx tratados como "offline" com backoff | `06-pwa-offline.md` |
| Dependência comprometida (SEG-09) | código malicioso no app ou no CI | Dependabot (alertas + PR mensal), `pnpm audit` no CI, lockfile congelado, actions fixadas por SHA, `permissions` mínimas, sem `pull_request_target` | `.github/workflows`, `12-qualidade-e-testes.md` |
| Rede insegura (SEG-10) | interceptar a sessão | HTTPS obrigatório + HSTS (painel), `__Host-` cookie, cabeçalhos de segurança | painel, `_headers`, Hono |
| Coleta de pistas (SEG-11) | descobrir versões e falhas | erros genéricos, 404 genérico, sem cabeçalho `X-Powered-By`, logs sem dados | middleware |

**Por que uma regra de rate limiting só:** o plano Free permite uma. Ela cobre todo `/api/*` com um limite folgado para o uso normal (um sync manda poucas requisições; uma fila grande de 100 alterações são 10 lotes). O login tem, além dela, o limite por conta no D1. O valor exato é ajustado na fase 1b olhando o uso real.

**Configuração no painel da Cloudflare (uma vez, fase 1b; nada disso fica no repositório):**
1. SSL/TLS: "Always Use HTTPS" e HSTS ligados.
2. Security › WAF: Free Managed Ruleset ligado; regra de rate limiting em `/api/*`.
3. Notifications: "HTTP DDoS Attack Alerter" para o e-mail do dono.
4. Conferir que a proteção DDoS automática está ativa (vem ligada).
Registrar em `09-roadmap.md` a data em que foi feito.

**Sob ataque:** seguir [`runbooks/site-sob-ataque.md`](runbooks/site-sob-ataque.md). Atenção: o modo "I'm Under Attack" da Cloudflare mostra um desafio no navegador e pode quebrar as chamadas da API feitas pelo app instalado; preferir as medidas do runbook.

## Privacidade
- Dados financeiros reais nunca vão para seeds, fixtures, screenshots, traces de teste, logs ou issues do repositório público.
- Os dados ficam sem criptografia no IndexedDB do celular: risco aceito, porque os aparelhos têm bloqueio de tela.
