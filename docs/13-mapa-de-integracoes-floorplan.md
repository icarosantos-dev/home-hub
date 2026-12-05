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

## O que fica no repositório
- O Floorplan cria a pasta `floorplan/` (`index.html`, `architecture.json`, `descriptions/`), que **se ignora no git**. Ela não é commitada: o mapa é de uso local e é gerado de novo a partir do código.
- Ele pode oferecer uma seção no `CLAUDE.local.md` (arquivo privado, fora do git). A regra pública de uso fica no `CLAUDE.md`.
- Mesmo assim vale a regra de dados pessoais: descrições do mapa nunca citam nomes ou valores reais.

## Como escrever o código para o mapa ficar fiel
O Floorplan liga cada requisição do front ao endpoint que a atende seguindo imports e rotas. Hono não aparece na lista de frameworks citados no README (Express, Next.js, Flask, FastAPI...). Por isso:
- Declare rotas de forma explícita e literal (`app.post('/api/sync', ...)`), um arquivo por grupo de rotas (`auth`, `me`, `sync`, `health`); não existem rotas por recurso (ver `05-api.md`); evite montar caminhos dinamicamente.
- O cliente HTTP usa caminhos literais iguais aos da API (`api.post('/api/sync')`), centralizados em `src/client/lib/api/`.
- **A validar na fase 1b (risco R-02):** se o mapa liga corretamente front → rotas Hono. Se não ligar, ajustar `floorplan/architecture.json` à mão ou registrar a limitação aqui.
