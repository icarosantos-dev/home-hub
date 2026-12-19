# 08 — Temas e UI

## Tema por usuário
Cada pessoa vê **o mesmo app** (mesmos menus, nomes de seções, telas e fluxos) com **visual próprio**: cores, ícones e estilos. O tema é escolhido por usuário e vale em qualquer aparelho em que ela entrar.

### O que um tema controla
| Aspecto | Exemplos | Como |
|---|---|---|
| Cores | fundo, superfícies, texto, destaque, sucesso/erro, cores de gráfico | tokens CSS (`--theme-*`) |
| Ícones | conjunto e estilo dos ícones (traço fino, preenchido, duotone, arredondado) | mapa de ícones do tema |
| Forma | arredondamento de cantos, espessura de bordas, sombras | tokens (`--theme-radius-*`, `--theme-border-width`, `--theme-shadow-*`) |
| Tipografia | família, peso, tamanho base | tokens (`--theme-font-*`), fontes auto-hospedadas (pacotes `@fontsource-variable`) |
| Modo | um modo por tema na v1 (`tema-a` claro, `tema-b` escuro) | modo complementar e "seguir o sistema" são ideia futura |

O tema **não** muda: textos, ordem dos menus, telas, espaçamentos, animações, regras de negócio, layout estrutural.

### Estrutura
```
src/client/theme/
├── contract.ts          # lista de tokens e nomes de ícones que TODO tema precisa fornecer (tipado)
├── ThemeProvider.tsx    # aplica o tema do usuário logado
├── Icon.tsx             # <Icon name="finances" /> -> resolve no mapa do tema ativo
└── themes/
    ├── tema-a/
    │   ├── tokens.css   # [data-theme="tema-a"] { --color-...; --radius-...; }
    │   ├── icons.ts     # { finances: ..., shopping: ..., chores: ..., add: ... } e categoryIcons { market: ..., home: ... }
    │   └── meta.ts      # id, nome exibido, prévia
    └── tema-b/ ...
```
Regras para o código:
- **Componentes nunca usam cor, raio, fonte ou ícone direto.** Só tokens (via Tailwind: `src/client/index.css` liga cada `--theme-*` a utilitários como `bg-surface`, `text-muted`, `rounded-card`) e `<Icon name="..." />` com **nomes semânticos** (`finances`, `add`, `expense`, `income`...) e, para categorias, `<CategoryIcon name="transport" />`. Um lint impede importar bibliotecas de ícones fora de `theme/themes/*`.
- `contract.ts` é a fonte da verdade: um tema só compila se fornecer todos os tokens e ícones. Teste automatizado percorre todos os temas.
- Ícones de categoria também são nomes semânticos (as chaves de `CATEGORY_ICONS` em `src/shared/categories.ts`), então mudam com o tema.
- Ícones da lista de compras (2b): `check` (marcar), `delete` (excluir), `edit` (editar), `refresh` (atualizar), `back` (voltar), além do `add` do botão "+".
- **Gestos têm alternativa por botão:** arrastar o item para o lado exclui, mas o botão "Excluir item" da tela de edição faz o mesmo; puxar a lista para baixo atualiza, mas o botão "Atualizar a lista" no topo também. O botão "+" (`src/client/components/ui/Fab.tsx`, 48 px) é contextual: cada tela diz o que ele faz (nova lista, adicionar item).
- Bibliotecas de ícones livres e tree-shakable (ex.: Lucide, Phosphor, Tabler). Cada tema importa só os ícones do seu mapa.
- Os dois temas vão juntos no app (são pequenos; sem carregamento sob demanda). Fontes ficam no cache do service worker (funciona offline).
- Nomes de temas são genéricos (`tema-a`, `oceano`...), **nunca nomes de pessoas** (repositório público).

### Escolha e persistência
- Preferência em `users.theme`: `{ "themeId": "<id>" }` (o campo `mode` entra quando existir o modo complementar) + `users.color` (cor de identificação da pessoa nos gráficos e listas, visível para os dois, independente do tema).
- A **barra do navegador** acompanha o tema. Em partes:
  - **Mecanismo:** a `theme-color` da página é a faixa de cima do app instalado no Android. Cada tema declara `barColor`, que é o próprio `--theme-bg` do tema em hex (um teste confere), e o `ThemeProvider` a aplica ao trocar de tema. O script de primeira pintura (`index.html`) aplica a cor lembrada antes de a tela aparecer, com um mapa próprio de cores: **ao criar um tema, atualizar `src/client/theme/themes/index.ts` e esse mapa** (`first-paint.test.ts` falha se faltar).
  - **Limitação:** o `theme_color` e o `background_color` do **manifesto** são fixos (vêm de `APP_*`) e **não acompanham o tema escolhido**. Eles pintam a tela de abertura e a **barra de baixo do Android com os três botões**. Testado em celular real em 2026-12-08: a barra de cima seguiu a `theme-color` da página; a de baixo ficou na cor do manifesto. Resultado no Rosa: a barra de cima é clara (`barColor` do Rosa) e a de baixo escura (manifesto). É conhecido e aceito, não é bug.
  - **Valores de produção:** `APP_THEME_COLOR` e `APP_BACKGROUND_COLOR` ficam em `#0a0b0c`, o fundo do Grafite: serve bem ao Grafite e é aceitável no Rosa. Mudar essas cores só vale depois de um deploy, e o Android leva até um dia para atualizar um app já instalado (desinstalar e instalar de novo é o jeito rápido).
  - **Ainda não testado em celular real:** a barra de gestos (a linha fina). O `viewport-fit=cover` já está no `index.html` (2026-12-19), e a barra inferior, o cabeçalho e as folhas de formulário usam `env(safe-area-inset-*)`; falta conferir no aparelho.
- Configurações listam os temas pelo nome e aplicam o escolhido na hora, salvando na conta (v1); a prévia antes de aplicar fica para depois, quando houver mais de dois temas. As 8 cores de identificação aparecem como bolinhas (rádio acessível, com o nome da cor); a cor que outro membro do lar já usa aparece desativada.
- Sem "piscar": script inline mínimo no `index.html` lê `themeId` do `localStorage` e define `data-theme` em `<html>` antes de renderizar. Após login/sync, o tema do servidor prevalece.
- Aparelho compartilhado: ao trocar de usuário, o tema troca junto.

### Temas iniciais (D-03, decidido em 2026-12-05)
Dois temas completos na fase 1b (um para cada membro). **Layout idêntico**: o tema A é a base, e o B troca só tokens e detalhes decorativos. Referência visual (tela Início): mockups em `docs/temp/temas/` (fora do git) e no canvas de design do projeto.

**Layout comum (não muda entre temas; redefinido em 2026-12-19 a partir de um modelo escuro de Finanças, ver "Polimento visual" em `09-roadmap.md`):** cartões com cantos de 18 px, borda fina e sombra; controles dentro dos cartões (botões, campos) com cantos de 12 px; cabeçalho com o selo de sync à esquerda (bolinha de estado + texto) e o avatar redondo de 44 px à direita, que abre Configurações; títulos de seção com a ação à direita ("+ Nova conta"); cartão de destaque do saldo com brilho no número (`--theme-balance-glow`, só onde o tema define); resumo do mês com uma barra que divide receitas e despesas; extrato denso, com ícone na categoria; barra inferior colada na base (largura toda, até 448 px), com um traço no topo da aba ativa e respeito à área segura do aparelho; botão "+" redondo de 48 px (área de toque ≥ 44 px) em degradê, acima da barra. A estrutura das telas, a ordem dos blocos e os textos não mudam.

| Token / detalhe | `tema-a` "Rosa" (modo claro) | `tema-b` "Grafite" (modo escuro) |
|---|---|---|
| Clima | feminino, conto de fadas de animação, gatinhos | escuro e moderno: quase preto com superfícies azuladas, verde e vermelho nos valores |
| Fonte títulos / texto | Fredoka 600 / Nunito 600–800 | Sora 600 / Manrope 500–800 |
| Fundo | `oklch(0.97 0.025 350)` + bolhas rosadas suaves | `oklch(0.15 0.003 260)` + bolhas grafite suaves |
| Superfície (cartões, barra) | `#fff` | `oklch(0.2 0.012 265)` |
| Texto / texto secundário | `oklch(0.32 0.09 350)` / `oklch(0.45 0.08 350)` | `oklch(0.95 0.003 260)` / `oklch(0.74 0.004 260)` |
| Destaque (links, aba ativa, ícones) | rosa `oklch(0.52 0.19 355)` | índigo `oklch(0.74 0.13 275)` |
| Fundo dos ícones | `oklch(0.94 0.04 350)` | `oklch(0.27 0.014 265)` |
| Cartão "Saldo do mês" | degradê rosa → magenta, texto branco | degradê grafite azulado com borda fina, texto branco, brilho no número |
| Botão "+" | rosa com texto branco | degradê verde-azulado → roxo com ícone escuro |
| Atenção (atrasado, despesa) | `oklch(0.48 0.18 25)` | `oklch(0.74 0.16 25)` |
| Ícones | traço arredondado 2,4 | traço 1,8 |
| Avatar | rosto de gatinho (ilustração original) | inicial com anel cinza |
| Detalhe decorativo | orelhas de gato no cartão do saldo, patinha no rótulo, brilhos e patinhas no fundo | brilho metálico no cartão do saldo, losangos pequenos |

Regras:
- Ilustrações **originais** (nada de personagens ou marcas de terceiros: o repositório é público).
- Detalhes decorativos são opcionais no contrato (`decorations` em `meta.ts`); os componentes nunca dependem deles.
- Fontes com licença livre (OFL), auto-hospedadas.
- **Um modo por tema na v1:** `tema-a` só claro, `tema-b` só escuro, como aprovado. O modo complementar (escuro do A, claro do B) fica como ideia futura; o contrato de tokens já permite adicioná-lo sem mexer em componentes.

Novos temas = nova pasta em `themes/`, sem mexer em componentes.

### Qualidade
- Todo tema passa contraste WCAG AA no seu modo (teste automatizado sobre os tokens).

## Navegação (mobile-first)
- Barra inferior com 4 abas: **Início** (resumo do mês + pendências), **Finanças**, **Compras**, **Afazeres**. Configurações pelo avatar no topo.
- Botão flutuante "+" contextual (nova despesa, novo item, nova tarefa). Entra com o primeiro módulo que tiver uma ação de criar (fase 2b); as páginas vazias da fase 1b não o mostram.
- Rotas: `react-router` (`/`, `/financas`, `/compras`, `/afazeres`, `/configuracoes`).
- Desktop (funciona por inteiro, mas não é otimizado): o mesmo layout mobile, centralizado com largura máxima (~480 px). Sem layout próprio para desktop.

## Telas principais
| Tela | Conteúdo |
|---|---|
| Início | resumo financeiro do mês (o mesmo do Painel, com o atalho "Ver finanças"; o convite para criar a primeira conta aparece só se não houver nenhuma, nem arquivada) e quantos itens faltam comprar nas listas. Num aparelho que ainda não terminou o primeiro sync, nem o convite nem "Nada para comprar" aparecem. Abaixo de Compras, um bloco de Afazeres com quantos estão atrasados ou são para hoje ("Nada para hoje" só depois que os afazeres foram baixados), que leva à lista (AF-06). Logo abaixo do resumo, a previsão do fim do mês e o bloco "Contas a pagar" com quantas estão atrasadas ou vencendo (FIN-20, FIN-21); a aba Finanças leva o mesmo número |
| Finanças › Contas a pagar | `/financas/a-pagar`, aberta pelo bloco "Contas a pagar" de Finanças e do Início: previstos agrupados em atrasadas, vencendo e a vencer; receitas nos seus próprios grupos. Um toque abre o formulário de lançamento preenchido com o valor estimado e a data de hoje (assinatura no cartão já cobrada: a data dela, que decide a fatura), com "Paguei" ou "Recebi" e "Pular este mês" (com desfazer) |
| Finanças › Recorrentes | `/financas/recorrentes`, aberta por um link em Finanças: despesas e receitas fixas por nome, com o valor estimado e a próxima data (ou "Pausado" / "Encerrado"). Botão flutuante cria; um toque edita, pausa ou exclui (excluir pede um segundo toque) |
| Finanças › Painel | o topo da própria tela de Finanças, sem rota à parte: 1) resumo do mês corrente (receitas, despesas e resultado; não acompanha o mês escolhido no extrato; o gasto em conta ou cartão arquivado continua contando) 2) previsão do fim do mês, com as parcelas que a compõem 3) bloco "Contas a pagar", com quantas estão atrasadas ou vencendo, que leva à lista 4) saldos das contas. Atalhos: cartões (na tela), relatórios, recorrentes, categorias e etiquetas |
| Finanças › Relatórios | `/financas/relatorios`, aberta por um link em Finanças, com três abas. **Categorias** (FIN-23): o gasto de cada categoria num mês, da maior para a menor, com setas para os meses anteriores; um toque abre o extrato daquele mês já filtrado pela categoria. **Mês a mês** (FIN-24, `/evolucao`): os últimos 12 meses, o atual primeiro e marcado "em andamento", com entrou, saiu e o resultado; escolhendo uma categoria, fica só o gasto dela. **Etiquetas** (FIN-25, `/etiquetas`): o gasto por etiqueta num intervalo de meses. Conta o mesmo que o resumo do mês: só o confirmado, compra no cartão no mês da compra, sem transferências, pagamentos de fatura e ajustes |
| Finanças › Contas e cartões | saldo por conta, com "Ajustar saldo" em cada uma (saldo do banco, data e a diferença enquanto se digita; o ajuste aparece na lista de lançamentos e abre só para ver ou excluir), conferência, e em cada cartão, inclusive os arquivados, "Ver faturas", que abre `/financas/cartoes/:cardId` (FIN-13): uma fatura por vez, começando pela atual, com setas para as anteriores e as seguintes, status, total, pago, falta pagar, "Pagar fatura" já apontado para ela e os lançamentos dela, que abrem o mesmo formulário de edição do extrato |
| Finanças › Lançamentos | extrato de um mês, agrupado por dia: setas para os outros meses (e "Voltar ao mês atual"), busca na descrição sem diferenciar acentos, e um painel "Filtros" recolhido (conta, cartão, categoria, etiqueta, pessoa, tipo) com a contagem dos ligados e "Limpar filtros". Contas, cartões, categorias e etiquetas arquivados continuam nos filtros, por causa dos meses antigos; a compra no cartão não aparece no filtro por conta. Ao salvar um lançamento, a tela vai para o mês dele |
| Novo lançamento | teclado numérico grande, tipo (despesa/receita/transferência), conta (cartão no bloco seguinte), categoria numa lista de escolha (chips ficam para quando houver espaço), data, quem pagou, descrição, etiquetas (digita-se o nome e Enter, vírgula ou o botão Adicionar; as que já existem aparecem para tocar, e o que ficou digitado entra ao salvar); parcelas chegam depois. Na lista, as etiquetas aparecem como chips sob a data. Aberto, o foco já está no valor e a conta usada por último vem escolhida: valor, categoria e Salvar |
| Compras | listas (Mercado, Farmácia, outras) → itens em ordem alfabética com check grande, comprados riscados no fim, "limpar comprados", sugestões ao digitar, frequentes, puxar para atualizar |
| Afazeres | lista única (atrasados, hoje, futuros por data, sem data). Cada linha tem um círculo grande para marcar como feito (desfazer por 5 s; se repete, o aviso diz quando volta) e o resto da linha abre a edição, onde também se exclui. A repetição só aparece no formulário depois de escolhida uma data. A aba mostra sobre o ícone quantos estão atrasados ou são para hoje, até "9+" (AF-06). "Feitos", no topo da tela, abre o histórico em `/afazeres/feitos`: o que foi feito, por quem e quando no relógio do lar, mais recentes primeiro, 50 por vez com "Mostrar mais"; só leitura, mas o "Desfazer" de um afazer recém-marcado continua na tela ao ir para lá (AF-05) |
| Configurações | perfil, tema, trocar senha, categorias (tela própria em `/configuracoes/categorias`, também a partir de Finanças), etiquetas (tela própria em `/configuracoes/etiquetas`, também a partir de Finanças: lista por nome, um toque abre renomear, trocar a cor ou arquivar; o nome de outra etiqueta pede confirmação para juntar; as arquivadas ficam numa lista com "Reativar"), instalar app, exportar dados, "Não enviadas" (alterações recusadas pelo servidor: o que foi tentado, o motivo e o botão "Dispensar" com confirmação; só aparece se houver), sair |

## Acessibilidade e interação
- Alvos de toque ≥ 44 px; foco visível; rótulos em todos os campos.
- Respeitar `prefers-reduced-motion`.
- Valores monetários com fonte tabular.
- Feedback imediato (otimista) em toda ação, já que a escrita é local.

## Gráficos
- Sem biblioteca: barras horizontais em SVG próprio (ADR-0008). Nome e valor sempre escritos; a barra é decorativa. Barras comparadas entre si usam a mesma escala (no "mês a mês", a mesma para os 12 meses).
- Barras de gasto usam o `accent` do tema (receitas, o `text-muted`). `categories.color` não identifica a barra: várias categorias padrão dividem a mesma cor. Por pessoa, a cor é `users.color`.
