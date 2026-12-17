# 13 — Mapa de integrações (Floorplan)

O projeto usa o **[Floorplan](https://github.com/haydenschmitty/floorplan)** (MIT, plugin do Claude Code) para manter um mapa interativo, em linguagem simples, de como as partes do app se conectam: telas → cliente HTTP → rotas `/api/*` → serviços → D1, além de serviços externos.

## Instalação (uma vez, na máquina de quem desenvolve)
```
claude plugin marketplace add haydenschmitty/floorplan
claude plugin install floorplan@floorplan
```
Requisitos: Node.js 18+ e Claude Code. Não precisa de chave de API.

## Uso
| Quando | Pedido ao Claude Code |
|---|---|
| Primeira vez com código (fim da fase 1b) | "Make me a floorplan of this app" |
| Ao fechar cada fase do roadmap | "Update the floorplan" |
| Sempre que quiser entender alguma parte | "Update the floorplan" e abrir o mapa |

O mapa abre no navegador local (o servidor só aceita conexões da própria máquina).

## Health check
O Floorplan tem uma checagem de erros comuns de segurança. Rodar ao fechar cada fase. Achados viram issue ou teste (ver `12-qualidade-e-testes.md`).
- **Fase 1b (2026-12-08):** sem achados (0 altos, 0 médios, 0 baixos) sobre 133 arquivos e 6 rotas.
- **Fase 2a (2026-12-09):** 0 altos, 0 médios e 1 baixo sobre 192 arquivos e 8 rotas. O baixo é um falso positivo: aponta `GET /api/sync` como sem verificação de login porque o mapa não reconhece o `syncRouter.use('/api/sync', requireSession)` escrito antes das rotas. A proteção existe e é testada (SEG-07, `sync.security.test.ts`: sem sessão, 401 e nenhuma leitura no D1).
- **Fase 2b (2026-12-09):** 0 altos, 0 médios e 1 baixo (o mesmo falso positivo do `GET /api/sync`) sobre 220 arquivos e 8 rotas. A 2b não criou rotas: as telas de compras só leem e gravam o banco local, e o sync é o mesmo da 2a.
- **Fase 3 (2026-12-16):** 0 altos, 0 médios e 2 baixos sobre 321 arquivos e 8 rotas. Um é o mesmo falso positivo do `GET /api/sync`; o outro é um arquivo sem uso, `src/client/theme/themes/category-icons.ts` (os ícones de categoria vivem em cada tema), a remover com o acordo do dono. A fase não criou rotas.
- **Fase 4 (2026-12-16):** 0 altos, 0 médios e 1 baixo (o mesmo falso positivo do `GET /api/sync`) sobre 338 arquivos e 8 rotas. A fase não criou rotas na API: afazeres passam pelo sync.
- **Fase 5 (2026-12-17):** 0 altos, 0 médios e 1 baixo (o mesmo falso positivo do `GET /api/sync`) sobre 352 arquivos e 8 rotas. A fase não criou rotas na API: as parcelas passam pelo sync.

## O que fica no repositório
- O Floorplan cria a pasta `floorplan/` (`index.html`, `architecture.json`, `descriptions/`), que **se ignora no git**. Ela não é commitada: o mapa é de uso local e é gerado de novo a partir do código.
- Ele pode oferecer uma seção no `CLAUDE.local.md` (arquivo privado, fora do git). A regra pública de uso fica no `CLAUDE.md`.
- Mesmo assim vale a regra de dados pessoais: descrições do mapa nunca citam nomes ou valores reais.

## Como escrever o código para o mapa ficar fiel
O Floorplan liga cada requisição do front ao endpoint que a atende seguindo imports e rotas. Hono não aparece na lista de frameworks citados no README (Express, Next.js, Flask, FastAPI...). Por isso:
- Declare rotas de forma explícita e literal (`app.post('/api/sync', ...)`), um arquivo por grupo de rotas (`auth`, `me`, `sync`, `health`); não existem rotas por recurso (ver `05-api.md`); evite montar caminhos dinamicamente.
- O cliente HTTP usa caminhos literais iguais aos da API (`api.post('/api/sync')`), centralizados em `src/client/lib/api/`.
- **Risco R-02 validado (2026-12-08, Floorplan 0.6.3):** o mapa liga as telas às rotas Hono, **desde que o roteador tenha um nome que ele reconhece**: `app`, `router` ou terminado em `Router` (`authRouter`, `meRouter`). Com `authRoutes` e `meRoutes` ele enxergava 1 das 6 rotas; depois do renome enxerga as 6 e liga 17 chamadas do cliente e dos scripts às rotas. `scripts/route-names.test.ts` trava o nome para o mapa não voltar a perder rotas.
  - **Limitação conhecida:** o método de uma chamada `fetch` só é lido quando está na mesma linha do caminho. Quando o mesmo caminho tem duas rotas (`GET /api/me` e `PATCH /api/me`) e o método está na linha de baixo, o mapa liga a chamada ao `GET`. A ligação tela → arquivo de rotas continua certa; só o detalhe do método erra, e o `profile.ts` leva uma anotação no mapa. Quando o cliente do sync existir, centralizar as chamadas num cliente com `api.post('/api/sync', …)` (o método vem no nome) resolve.
