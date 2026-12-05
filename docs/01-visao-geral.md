# 01 — Visão geral

## Problema
Os moradores não têm um lugar único e fácil para ver **para onde o dinheiro está indo**, combinar **o que comprar no mercado** e dividir **as tarefas da casa**. Planilhas e apps genéricos são pesados no celular ou não são compartilhados.

## Objetivo
Um app instalável no celular (PWA), rápido de abrir e de registrar, onde os dois veem os mesmos dados em tempo quase real.

**Prioridade:** finanças > lista de compras > afazeres.

## Usuários
- **Membros do lar** (hoje, 2 adultos): cada um com conta própria, mesmo "lar" (household), mesmo acesso aos dados.
- **Acesso restrito:** só entra quem o dono do projeto autorizar. Não há cadastro público, nem tela de criar conta; contas são criadas apenas pelo dono via script. Ver `07-autenticacao-e-seguranca.md`.
- Sem papéis/permissões diferentes na v1 (ambos são membros iguais).

## Princípios
1. **Registrar uma despesa em menos de 10 segundos** (abrir app → valor → categoria → salvar).
2. **Mobile-first**: projetado para 360–430 px, usável com uma mão.
3. **Offline**: abrir, consultar e registrar sem internet; sincroniza quando voltar.
4. **Custo zero**: tudo no plano gratuito da Cloudflare.
5. **Simples antes de completo**: sem contabilidade complexa.
6. **Cada um com sua cara**: tema visual por usuário.
7. **Seguro e de pé**: resiste a ataques comuns (injeção, XSS, força bruta, DDoS) sem sair do ar nem perder dados (SEG-01..12).

## Escopo (fases 1–7, ver `09-roadmap.md`)
- Contas de usuário, login, tema por usuário.
- Finanças (dinheiro do lar todo junto, sem acerto de contas entre membros):
  - contas bancárias com saldo, receitas, despesas, transferências, categorias simples e etiquetas, ajuste e conferência de saldo;
  - cartões de crédito com fatura e parcelas (gasto conta na data da compra; cada parcela no seu mês);
  - contas a pagar e receitas previstas, com previsão do saldo no fim do mês;
  - relatórios por categoria, etiqueta e evolução mensal.
- Listas de compras compartilhadas e contínuas: Mercado e Farmácia fixas, outras criadas pelos membros; marcar e limpar comprados, sugestões, itens frequentes e aviso de repetido. Sem ligação com as finanças.
- Afazeres: lista simples e única da casa para lembrar o outro, com data e repetição opcionais e histórico do que foi feito.

## Ideias futuras (sem compromisso)
Orçamento por categoria, importar extrato bancário (OFX/CSV), notificações push, metas de economia, anexar comprovante, modo complementar dos temas, Background Sync (enviar pendências com o app fechado).

## Fora de escopo
- Integração bancária / Open Finance.
- Múltiplas moedas.
- Múltiplos lares por usuário.
- Contabilidade de dupla entrada, investimentos, impostos.
- App nativo em loja.
