# ADR-0008 — Gráficos em SVG próprio, sem biblioteca

**Status:** Aceita (decisão D-02, fase 7)

## Contexto
Os relatórios (FIN-23 a FIN-25) precisam comparar valores: por categoria, por etiqueta e por mês, numa tela de 360 px, offline e nos dois temas. A CSP de produção não permite estilo inline.

## Decisão
Barras horizontais em SVG próprio, com o nome e o valor sempre escritos ao lado. O comprimento é um atributo do `<rect>` (não exige estilo inline) e a cor vem dos tokens do tema.

## Alternativas
- Biblioteca de gráficos (Recharts, Chart.js e afins): pesa no bundle de um PWA e traz eixos, tooltips e animações que estas telas não usam; várias aplicam estilo inline.
- Rosca: comparar fatias é mais difícil do que comparar barras, e os nomes não cabem em 360 px.

## Consequências
- Nenhuma dependência nova.
- O texto é a fonte da informação; a barra é decorativa e fica escondida do leitor de tela.
- Um gráfico de outro tipo (linha, área empilhada) reabre a decisão.
