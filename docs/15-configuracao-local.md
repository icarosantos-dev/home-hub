# 15 — Configuração fora do git

Nome do app, cores e outros detalhes de identidade **não ficam no repositório público**. O esquema é o mais simples possível: arquivos locais para a sua máquina e alguns Secrets cadastrados uma vez no GitHub para o deploy.

## Onde cada coisa fica
| O quê | Onde | Versionado? |
|---|---|---|
| Valores de desenvolvimento | `.env.dev` (sua máquina) | **não** |
| Seus valores de produção, como anotação de referência | `.env.prod` (sua máquina) | **não** |
| Modelos com valores genéricos | `.env.dev.example`, `.env.prod.example` | sim |
| Valores de produção usados no deploy (`APP_*`, `PROD_URL`) e segredos do deploy | **Secrets** do ambiente `production` no GitHub (cadastrados uma vez, à mão, copiando do `.env.prod`). **Nunca Variables**: Variables aparecem em texto puro no log do Actions, que é público em repositório público; Secrets são mascarados | não |
| Domínio | Configurado **uma vez no painel da Cloudflare** (Workers → Custom Domain) | não |
| Nome do Worker, nome e id do banco | `wrangler.jsonc`, com nomes genéricos (`home-hub`) | sim (não identificam ninguém; o id do banco não dá acesso sem a conta) |
| `account_id` da Cloudflare | Secret `CLOUDFLARE_ACCOUNT_ID` no CI; na máquina do dono, o login do `wrangler` | não |
| Proteções da Cloudflare (rate limiting em `/api/*`, Free Managed Ruleset, HTTPS/HSTS, alerta de DDoS) | Configuradas **uma vez no painel da Cloudflare** (`07-autenticacao-e-seguranca.md` › Resistência a ataques) | não |

Não há scripts de geração de configuração: o Vite lê `.env.dev` no desenvolvimento, e o `deploy.yml` passa os Secrets do ambiente `production` para o build e o smoke test, sem imprimi-los.

## Chaves
| Chave | Exemplo genérico | Usada em |
|---|---|---|
| `APP_NAME` | `Casa` | título, manifest, tela de login |
| `APP_SHORT_NAME` | `Casa` | nome embaixo do ícone (até 12 caracteres) |
| `APP_DESCRIPTION` | `Finanças, compras e afazeres da casa` | manifest |
| `APP_THEME_COLOR` | `#c2185b` | manifest: barra de cima antes de o app carregar e barra de baixo do Android (não muda com o tema; ver `08-temas-e-ui.md`) |
| `APP_BACKGROUND_COLOR` | `#ffffff` | manifest: tela de abertura do PWA (não muda com o tema; ver `08-temas-e-ui.md`) |
| `APP_DEFAULT_THEME` | `tema-a` | tema da tela de login |
| `PROD_URL` | `https://casa.example.com` | só `.env.prod` e Secret: smoke test do deploy (nunca impresso no log) |
| `HOUSEHOLD_TIMEZONE` | `America/Sao_Paulo` | script `create-user` (padrão do lar) |
| `HOUSEHOLD_CURRENCY` | `BRL` | script `create-user` |
| `DEV_TUNNEL_ALLOWED_MAIL` | `membro-a@example.com` | só `.env.dev`: protege o túnel do `pnpm dev:phone` |
| `PERSONAL_DATA_DENYLIST` | `nome1,nome2` | palavras que nunca podem aparecer no repositório (hook local); no CI vem de um Secret do GitHub |

Regras:
- Os valores da tabela são só exemplos genéricos. Na produção do dono, as duas cores do manifesto (`APP_THEME_COLOR` e `APP_BACKGROUND_COLOR`) usam o fundo do tema Grafite (`#0a0b0c`), porque a barra de baixo do Android segue o manifesto e não o tema escolhido (ver `08-temas-e-ui.md`). Ao criar os Secrets, não copie as cores do exemplo.
- Nos arquivos `.env`, valores com `#` (as cores) vão entre aspas (`APP_THEME_COLOR="#c2185b"`): sem aspas o `#` vira comentário e o valor fica vazio. Nos Secrets do GitHub, sem aspas.
- Toda chave nova entra primeiro no `.example` (com valor genérico) e nesta tabela.
- O código falha com mensagem clara se uma chave obrigatória estiver faltando.
- O que o navegador recebe (nome, cores) fica visível para quem abre o app. Isso é esperado; o objetivo é não deixar no repositório nem nos logs.
- Nenhum valor destes arquivos aparece em log, mensagem de erro, commit ou PR (ver `10-convencoes.md` › Dados sensíveis).
