# 02 — Requisitos

IDs estáveis (`AUTH-01`, `FIN-03`...) para referenciar em issues, PRs e testes.

## Geral
- **GER-01** Interface em pt-BR; moeda BRL; datas no formato dd/mm/aaaa.
- **GER-02** Funciona em celular (360 px+) e desktop; instalável como PWA. **Plataforma alvo: Android (Chrome)**, que é o que os membros usam. Desktop em Chrome/Edge roda o app inteiro (inclusive registrar), mas não é otimizado nem testado à parte. iOS não é testado (deve abrir, mas sem garantia).
- **GER-03** Alterações de um usuário aparecem para o outro ao abrir o app ou ao puxar para atualizar (sem tempo real obrigatório na v1).
- **GER-04** Todo registro mostra quem criou/alterou.
- **GER-05** Exportar dados (backup manual) em JSON restaurável e CSV, a partir de Configurações (fase 2, antes de qualquer dado real). Detalhes em `14-backup.md`.
  - Aceite: exportar → restaurar com o script num banco vazio → dados idênticos.
- **GER-06** Nome, cores e tema padrão do app vêm de configuração fora do repositório (`.env.dev` local; Secrets no deploy; ver `15-configuracao-local.md`). Chave obrigatória ausente ou inválida falha com mensagem que cita só o nome da chave, nunca o valor.
- **GER-07** Dados pessoais e segredos nunca entram no repositório nem nos logs: o hook `pre-commit` e o CI barram palavras da lista proibida e segredos, e a verificação reporta só arquivo e linha, nunca a palavra encontrada. Regras em `10-convencoes.md` › Dados sensíveis.
- **GER-08** A documentação não pode apontar para o que não existe: `pnpm check:docs` confere links, caminhos citados e IDs de requisito (`12-qualidade-e-testes.md` › Consistência da documentação).

## Contas e autenticação (fase 1b)
- **AUTH-01** Login com e-mail e senha. **Só entra quem foi autorizado pelo dono do projeto**: não existe cadastro público nem tela de criar conta. Qualquer e-mail que não esteja na tabela `users` é recusado com a mesma mensagem genérica de senha errada e no mesmo tempo de resposta (ver `07-autenticacao-e-seguranca.md`).
- **AUTH-02** Sessão longa (30 dias, renovada com o uso) para não pedir login toda hora no celular.
- **AUTH-03** Logout encerra a sessão no servidor e limpa os dados locais do usuário, **mas nunca descarta alterações não enviadas**.
  - Aceite: com pendências na fila, o app tenta sincronizar; se não conseguir (offline), o logout fica bloqueado com a mensagem "Há N alterações ainda não enviadas. Conecte-se para sair." Não existe opção de descartar.
  - Aceite: sessão expirada (ou senha trocada em outro aparelho) **não** apaga nada local; o app pede login de novo e, se for o mesmo usuário, envia a fila. Cada membro usa o próprio aparelho: se outro usuário tentar entrar com a fila ainda cheia, o login é recusado com a mesma mensagem ("Há N alterações ainda não enviadas...").
  - Aceite: a lista "Não enviadas" (alterações recusadas pelo servidor, SYNC-01) conta como pendência: enquanto não estiver vazia, o logout e o login de outro usuário ficam bloqueados da mesma forma. Ela só esvazia quando o usuário **dispensa** cada item explicitamente, com confirmação.
- **AUTH-04** Usuário pode trocar nome de exibição, cor de identificação (uma de 8 cores fixas do contrato de tema; o `create-user` dá uma padrão diferente a cada membro) e senha.
  - Aceite: sem internet, as opções de perfil, tema e senha ficam desativadas com a mensagem "Conecte-se para alterar" (elas usam `/api/me` direto, sem `outbox`).
- **AUTH-05** Contas são criadas **somente pelo dono do projeto**, via script de linha de comando (`scripts/create-user.ts`), que exige acesso à conta Cloudflare. O script gera uma senha temporária.
  - Aceite: no primeiro login com senha temporária, o app obriga a definir uma senha nova antes de qualquer outra tela.
- **AUTH-06** O dono pode desativar uma conta via script (`scripts/disable-user.ts`); isso encerra todas as sessões dela imediatamente.

## Temas (fase 1b)
- **TEMA-01** Cada usuário escolhe seu tema. Um tema muda **cores, ícones e estilos** (cantos, bordas, sombras e fonte), mantendo menus, nomes de seções e telas iguais para todos. Na v1 cada tema tem um modo (`tema-a` claro, `tema-b` escuro); o modo complementar é ideia futura. Preferência salva na conta e aplicada em qualquer dispositivo.
  - Aceite: dois temas completos na fase 1b; trocar de tema não altera nenhum texto nem a navegação.
- **TEMA-02** O tema é aplicado antes da primeira pintura (sem "piscar").
- **TEMA-03** Cada usuário tem uma cor de identificação usada nos gráficos e listas ("quem pagou", "quem fez").

## Finanças
Modelo de uso: **dinheiro do lar é todo junto**. Não há divisão de despesas nem acerto de contas entre membros; o app registra quem pagou/recebeu e quem lançou, só para informação.

Etapas (ver `09-roadmap.md`): **F1** básico + cartão mínimo e pagamento de fatura (fase 3) · **F2** tela da fatura e parcelas (fase 5) · **F3** previsão (fase 6) · **F4** relatórios (fase 7).

### F1 — Básico (fase 3)
- **FIN-01 Contas.** Cadastrar contas (corrente, poupança, carteira, outra) com nome, tipo, saldo inicial e data do saldo inicial. Arquivar conta sem perder o histórico.
  - Aceite: saldo da conta = (último saldo informado em ajuste, ou saldo inicial) + receitas − despesas + transferências recebidas − transferências enviadas − pagamentos de fatura, contando só lançamentos confirmados. Sem ajuste, valem os movimentos **a partir do dia** da data do saldo inicial (o saldo inicial é o do início desse dia); com ajuste, valem os posteriores a ele (regra em `04-modelo-de-dados.md`).
- **FIN-02 Despesa.** Valor, data (padrão hoje), conta **ou** cartão de pagamento, categoria, descrição opcional, etiquetas opcionais, quem pagou (padrão: eu).
  - Aceite: fluxo completo em até 3 toques após digitar o valor; teclado numérico abre automaticamente; a última conta usada vem pré-selecionada.
- **FIN-03 Receita.** Valor, data, conta de destino, categoria de receita, quem recebeu, descrição, etiquetas.
- **FIN-04 Transferência.** Entre duas contas do lar (ex.: corrente → poupança). Não conta como receita nem despesa.
- **FIN-05 Editar e excluir** lançamentos (exclusão com "desfazer" por 5 segundos).
  - Aceite: desfazer dentro da janela restaura o lançamento nos dois aparelhos (a exclusão só é enviada depois que a janela acaba; ver `06-pwa-offline.md`).
- **FIN-06 Categorias.** Lista simples (sem subcategorias), separada por despesa/receita. Categorias padrão pré-criadas; criar, renomear, mudar ícone/cor e arquivar (nunca apagar categoria com lançamentos).
- **FIN-07 Etiquetas.** Etiquetas livres no lançamento (ex.: "viagem", "reforma"), criadas ao digitar, com sugestão das já existentes. Um lançamento pode ter várias (até 10, nome de até 30 caracteres; "Viagem" e "viagem" são a mesma). Depois de criadas, podem ser renomeadas, recoloridas e arquivadas numa tela própria; renomear para um nome que já existe junta as duas, e arquivar tira a etiqueta das sugestões e dos relatórios sem mexer nos lançamentos.
- **FIN-08 Ajuste rápido de saldo.** Em uma conta, informar o saldo real do banco em uma data (padrão hoje). O app guarda o **saldo informado** (não a diferença) e passa a calcular o saldo a partir dele; a diferença é só exibida. Não aparece como receita ou despesa no painel. Regra detalhada em `04-modelo-de-dados.md`.
  - Aceite: ajustar o saldo hoje e depois lançar um gasto de hoje reduz o saldo (lançamentos da mesma data criados depois do ajuste contam).
  - Aceite: se o outro membro sincronizar depois um gasto com data anterior ao ajuste, o saldo atual continua igual ao informado + movimentos posteriores.
- **FIN-09 Extrato.** Lista de lançamentos do mês agrupada por dia, com filtros por conta, cartão, categoria, etiqueta, pessoa e tipo; busca por descrição; navegação entre meses.
- **FIN-10 Painel (ordem fixa de prioridade).** O período é sempre o **mês do calendário** (dia 1 ao último dia), no fuso do lar; vale para painel, previsão, extrato e relatórios.
  1. Resumo do mês: total de receitas, total de despesas e resultado (receitas − despesas).
  2. Previsão do saldo no fim do mês (disponível a partir da F3; antes disso o bloco não aparece).
  3. Contas a pagar vencendo e atrasadas (a partir da F3).
  4. Saldo de cada conta e saldo total.
  - Fatura dos cartões, gráfico por categoria, evolução mensal e totais por etiqueta ficam em telas próprias, acessíveis a partir do painel.

### F2 — Cartões de crédito (FIN-11, FIN-12, FIN-15 e o cálculo da fatura na fase 3; tela da fatura e parcelas na fase 5)
- **FIN-11 Cartões (fase 3).** Cadastrar cartão com nome, dia de fechamento, dia de vencimento, conta usada para pagar (padrão) e limite opcional (só guardado: o limite disponível não é calculado). O cartão não tem dono: vale para os dois membros e cada compra diz quem comprou. Arquivar tira o cartão do formulário de compra; se ainda houver fatura a pagar, ele continua na lista, só para "Pagar fatura", até zerar. Na despesa, o campo "Pago com" junta contas e cartões (receita e transferência só usam contas).
- **FIN-12 Gasto no cartão conta na data da compra (fase 3).** Para o painel e o extrato, a despesa no cartão entra no mês em que foi feita (não no mês do pagamento da fatura).
- **FIN-13 Fatura.** Cada compra é associada a uma fatura (mês de vencimento) pela regra de fechamento (ver `04-modelo-de-dados.md`). O mês da fatura é calculado desde a fase 3, quando a compra é lançada e quando a data ou o cartão mudam, **exceto se a pessoa o corrigiu à mão** no campo "Fatura" (a correção é mantida ao editar a data; trocar de cartão recalcula). Mudar o fechamento ou o vencimento do cartão não recalcula compras antigas. A tela do cartão (fase 5) mostra a fatura atual (aberta), a próxima e as anteriores, com total e lançamentos.
  - Aceite: a regra de fechamento é uma função pura testada nos limites (compra no dia do fechamento, meses de 28–31 dias, virada de ano).
- **FIN-14 Parcelamento.** Ao lançar uma compra parcelada (N vezes), o app cria N parcelas; **cada parcela conta como despesa no seu mês** e entra na fatura correspondente. Exibição "3/10". Editar/excluir oferece "só esta parcela" ou "esta e as próximas".
  - Aceite: a soma das parcelas é igual ao total; a diferença de centavos vai na primeira parcela.
  - Vale para compra no cartão, de 2 a 48 vezes. O que "esta e as próximas" altera está em `04-modelo-de-dados.md` › Parcelamento.
- **FIN-15 Pagamento da fatura (fase 3).** Registrar pagamento (total ou parcial) a partir de uma conta, escolhendo a fatura (a lista mostra as que ainda têm saldo), a conta (a do cartão vem preenchida), o valor (vem o que falta), a data e quem pagou. Valor maior que o que falta é aceito, só com um aviso. É uma movimentação conta → cartão: reduz o saldo da conta, **não** é despesa (as compras já foram contadas). Fatura mostra status: aberta, fechada, paga, paga parcialmente.

### F3 — Previsão e contas a pagar (fase 6)
- **FIN-16 Lançamentos recorrentes previstos.** Cadastrar despesas fixas (aluguel, luz, internet, assinaturas) e receitas fixas (salário) com valor estimado, dia, conta ou cartão, categoria e frequência (mensal ou anual), início e fim opcional.
- **FIN-17 Geração automática.** O app cria cada ocorrência como lançamento **previsto** (não afeta saldos nem totais confirmados), com até 2 meses de antecedência. A geração é idempotente (o mesmo mês nunca gera duas vezes, mesmo com os dois celulares offline).
- **FIN-18 Contas a pagar.** Lista de previstos com status: a vencer, vencendo (até 3 dias), atrasado. Ao pagar, o usuário confirma valor e data reais (valor pré-preenchido com o estimado, data com a de hoje, ou com a da cobrança se for no cartão e já passou); o lançamento vira confirmado.
- **FIN-19 Receitas previstas** funcionam igual: confirmar quando o dinheiro entrar.
- **FIN-20 Previsão do fim do mês.** Saldo total atual das contas + receitas previstas ainda não confirmadas do mês − despesas previstas ainda não confirmadas do mês (pagas por conta), **incluindo as atrasadas de meses anteriores** − o que **falta pagar** das faturas com vencimento no mês (total menos pagamentos já feitos).
  - Entram também o que já está lançado com data de amanhã ao fim do mês e, na fatura do mês, as assinaturas no cartão ainda não confirmadas. Receita atrasada de mês anterior e fatura de mês anterior sem pagamento não entram (ver `04-modelo-de-dados.md` › Previsão).
  - Aceite: fatura parcialmente paga entra só pelo restante; conta prevista atrasada do mês passado entra na previsão.
- **FIN-21 Alertas de vencimento** dentro do app (badge e destaque no Início). Notificação push fica como ideia futura.

### F4 — Relatórios e conferência (fase 7)
- **FIN-22 Conferência detalhada.** Por conta e período, marcar lançamentos como "conferido com o extrato"; a tela mostra saldo do app, saldo informado do banco e a diferença até zerar.
- **FIN-23 Gastos por categoria** no mês (gráfico + lista), com toque para ver os lançamentos.
- **FIN-24 Evolução mensal:** receitas, despesas e resultado dos últimos 12 meses; gasto por categoria ao longo dos meses.
- **FIN-25 Totais por etiqueta:** quanto foi gasto em cada etiqueta, em qualquer período (um intervalo de meses inteiros, começando nos últimos 12). Um gasto com duas etiquetas conta nas duas.

### Ideias futuras (finanças)
Orçamento/limite por categoria; notificações no celular (contas e afazeres vencendo); importar extrato do banco (OFX/CSV) com sugestão de categoria e detecção de duplicados; anexar comprovante; metas de economia; notificações push de vencimento.

## Lista de compras (fase 2)
Modelo de uso: **listas contínuas**. Cada lista existe sempre; os itens vão sendo adicionados durante a semana e saem depois de comprados.

- **COMP-01 Listas fixas e próprias.** "Mercado" e "Farmácia" existem sempre (criadas automaticamente pelo app no primeiro sync; ver `04-modelo-de-dados.md`) e **não podem ser apagadas nem renomeadas**. Os membros podem criar outras listas, renomeá-las e apagá-las.
  - Ordem na tela fixa: Mercado, Farmácia e depois as outras em ordem alfabética.
  - Aceite: apagar uma lista própria pede confirmação e informa quantos itens pendentes ela tem.
- **COMP-02 Item.** Nome (obrigatório), quantidade e unidade opcionais em campos separados (ex.: 2 · cx, 1 · kg, 500 · g) e observação opcional (ex.: "integral, marca X").
  - Unidades sugeridas: un, kg, g, L, ml, cx, pct, dz; campo aceita texto livre.
- **COMP-03 Ordem.** Itens pendentes em ordem alfabética; itens comprados ficam no fim, riscados, também em ordem alfabética.
- **COMP-04 Marcar como comprado** com um toque; tocar de novo desmarca. O item fica riscado no fim da lista até alguém usar "limpar comprados".
- **COMP-05 Limpar comprados.** Remove da lista todos os itens marcados (com "desfazer" por 5 segundos). Os itens removidos ficam guardados no histórico, que alimenta as sugestões.
- **COMP-06 Sugestão ao digitar.** Ao escrever, o app sugere itens já usados **naquela lista**, preenchendo a última quantidade, unidade e observação usadas.
  - Até 5 sugestões, cujo nome começa com o texto digitado ou tem uma palavra que começa com ele (sem diferença de maiúsculas e acentos), ordenadas pelo número de compras nos últimos 90 dias e, no empate, em ordem alfabética.
- **COMP-07 Itens frequentes.** Área na lista com os 12 itens mais comprados nela nos últimos 90 dias, que ainda não estão pendentes; um toque adiciona.
  - "Comprado" = item marcado e removido por "limpar comprados" (`cleared_at` nos últimos 90 dias), contado por nome normalizado (`name_key`).
- **COMP-08 Aviso de repetido.** Se um item com o mesmo nome (sem diferença de maiúsculas e acentos) já está pendente na lista, o app avisa.
  - Os dois têm quantidade e a mesma unidade: oferece **somar a quantidade**, adicionar mesmo assim ou cancelar.
  - Nos demais casos (sem quantidade ou unidades diferentes): mostra "já está na lista" e oferece adicionar mesmo assim ou cancelar.
- **COMP-09 Offline total** dentro do mercado: adicionar, marcar, desmarcar e limpar funcionam sem sinal (requisito forte).
- **COMP-10 Atualização.** Mudanças do outro membro aparecem ao abrir o app ou ao **puxar a tela para baixo** na lista. Sem atualização automática periódica (economia de bateria e dados).

- **COMP-11 Editar e excluir item.** Tocar no item abre a edição (nome, quantidade, unidade, observação). Arrastar para o lado exclui o item (pendente ou comprado), com "desfazer".

Fora do escopo: ligação com as finanças, preço, foto, quem adicionou o item.
Ideia futura: agrupar por seção do mercado, com ordem das seções configurável.

## Afazeres (fase 4)
Modelo de uso: **uma lista simples e única da casa** para um lembrar o outro de alguma coisa. Sem dono: qualquer um faz.

- **AF-01 Criar afazer.** Texto (obrigatório), data opcional e repetição opcional. Editar e excluir a qualquer momento.
- **AF-02 Repetição.** Diária, semanal, mensal ou anual, sempre a partir da data do afazer (repetição exige data). A próxima data é calculada a partir da data prevista, não do dia em que foi feito.
- **AF-03 Ordem da lista.** Atrasados primeiro, depois os de hoje, depois os com data futura (por data) e por fim os sem data (mais antigos primeiro). Atrasados e de hoje com destaque ("atrasado", "hoje").
- **AF-04 Marcar como feito.** Some da lista na hora, com "desfazer" por 5 segundos. Se tiver repetição, reaparece com a próxima data.
  - Aceite: marcar, desfazer e marcar de novo a mesma ocorrência deixa exatamente uma conclusão no histórico (ver `04-modelo-de-dados.md`).
- **AF-05 Histórico simples.** Tela "Feitos" com o que foi feito, por quem e quando (mais recentes primeiro).
- **AF-06 Avisos só dentro do app.** Número de atrasados + de hoje na aba Afazeres e um bloco no Início. Sem notificações no celular (ideia futura).

Fora do escopo: responsável, prioridade, subtarefas, observações, notificações push.

## Sincronização (fase 2, usada por todos os módulos)
- **SYNC-01** Todos os módulos funcionam offline com fila de alterações e sincronização automática. O sync nasce completo na fase 2, com a lista de compras: cursor sequencial, paginação, época, backoff, versão do app, retenção de exclusões para o "desfazer" e testes de cenários offline.

## Segurança: resistir a ataques comuns (contínuo, desde a fase 1a)
Requisito do sistema: o app precisa **continuar no ar e com os dados íntegros** diante dos ataques comuns na internet. Cada item tem teste automatizado (nome do teste cita o ID) ou um passo verificável no painel da Cloudflare. Como cada defesa funciona está em `07-autenticacao-e-seguranca.md` › Resistência a ataques.

- **SEG-01 Injeção de SQL.** Todo acesso ao D1 usa consultas parametrizadas (Drizzle ou `prepare().bind()`); é proibido montar SQL concatenando texto (lint bloqueia `sql.raw` e template strings em consultas).
  - Aceite: payloads clássicos (`' OR 1=1 --`, `'; DROP TABLE users; --`, `" OR ""="`) em todo campo de texto do login e do sync são gravados literalmente ou recusados pela validação, nunca alteram outra linha nem causam erro 500.
- **SEG-02 Entrada validada e limitada.** Toda entrada passa por schema Zod estrito no servidor, com tamanho máximo por campo (ex.: nome 120, descrição 500, observação 1.000 caracteres; valor até R$ 10 milhões), corpo da requisição de no máximo 64 KB e no máximo 10 mutações por lote.
  - Aceite: corpo maior que o limite → 413; campo inválido ou grande demais → mutação `rejected`, sem erro 500.
- **SEG-03 XSS (script injetado).** Texto do usuário nunca vira HTML: React escapa por padrão, `dangerouslySetInnerHTML` e `innerHTML` são proibidos pelo lint, e a CSP não permite script inline sem hash.
  - Aceite: descrição `<script>alert(1)</script>` ou `<img src=x onerror=alert(1)>` aparece como texto; a resposta de `/` traz CSP sem `unsafe-inline`.
- **SEG-04 CSRF e clickjacking.** Escritas só com `Content-Type: application/json` e `Origin` igual ao host; cookie `SameSite=Lax`; o app não pode ser aberto dentro de `<iframe>` de outro site (`frame-ancestors 'none'`).
  - Aceite: POST com `Origin` de outro site → 403; POST com formulário (`application/x-www-form-urlencoded`) → 415.
- **SEG-05 Força bruta e vazamento de senhas.** Limite de tentativas por IP (WAF) e por conta (D1), mesma resposta e mesmo tempo para e-mail inexistente, senha mínima de 12 caracteres (AUTH-01). A troca de senha (`POST /api/me/password`) tem limite próprio: 10 senhas atuais erradas por membro e por hora, depois `429 TOO_MANY_ATTEMPTS` até a janela vencer.
  - Aceite: a 21ª falha em uma hora para a mesma conta é recusada mesmo com a senha certa, até a janela acabar.
- **SEG-06 Acesso indevido a dados (IDOR).** Nenhuma requisição lê, altera ou exclui registro de outro lar, nem com id adivinhado ou copiado.
  - Aceite: teste com dois lares cobre leitura, upsert, exclusão e ids referenciados.
- **SEG-07 Inundação de requisições (DDoS e abuso).** O app continua utilizável sob inundação:
  - proteção DDoS automática da Cloudflare (camadas 3, 4 e 7, sem custo) e Free Managed Ruleset do WAF ligados;
  - arquivos estáticos (o app em si) não executam o Worker, então não consomem a cota diária;
  - a regra de rate limiting gratuita do WAF limita requisições a `/api/*` por IP antes de chegarem ao Worker;
  - requisição sem cookie de sessão é recusada sem consultar o D1, e `/api/health` não toca no banco.
  - Aceite: verificado no painel (regras ativas) e por teste: `/api/sync` sem cookie responde 401 com zero consultas ao D1.
- **SEG-08 Continuar funcionando se o servidor cair.** Se a API ficar indisponível (ataque, cota diária esgotada, erro 429/5xx), o app segue abrindo e registrando offline, sem perder a fila, e sincroniza quando o servidor voltar.
  - Aceite: E2E com a API respondendo 429 e 503: o app abre, registra um item e envia depois que a API volta.
- **SEG-09 Dependências e cadeia de suprimentos.** Alertas do Dependabot ligados; CI falha com vulnerabilidade alta ou crítica em dependência de produção (`pnpm audit --prod --audit-level high`); `pnpm install --frozen-lockfile`; actions do GitHub fixadas por SHA, `permissions` mínimas em cada workflow e nunca `pull_request_target`.
- **SEG-10 Cabeçalhos de segurança e HTTPS.** HTTPS obrigatório com HSTS (configurado no painel da Cloudflare), CSP, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy` restritiva, tanto na página (`_headers`) quanto na API.
  - Aceite: smoke test pós-deploy confere os cabeçalhos em `/` e em `/api/health`.
- **SEG-11 Erros sem pistas.** Respostas de erro nunca trazem stack trace, SQL, versão de biblioteca nem dados de outro registro; rotas inexistentes respondem 404 genérico.
- **SEG-12 Alerta e reação.** Alerta de ataque DDoS por e-mail (notificação gratuita da Cloudflare) configurado, e runbook [`site-sob-ataque.md`](runbooks/site-sob-ataque.md) com os passos para conter um ataque sem derrubar o app instalado.

Não se aplica hoje (o app não tem): upload de arquivos, chamadas do servidor para outros sites (SSRF), páginas renderizadas no servidor. **Toda funcionalidade nova que trouxer um desses itens exige revisar esta seção antes do código** (ex.: anexar comprovante, das ideias futuras).

## Requisitos não funcionais
- **RNF-01** Primeira carga < 2 s em 4G; abertura com cache < 1 s.
- **RNF-02** Bundle JS inicial < 200 KB gzip.
- **RNF-03** Lighthouse PWA/Acessibilidade ≥ 90.
- **RNF-04** Uso do D1 bem abaixo do limite gratuito (ver `03-arquitetura.md`).
- **RNF-05** Dados acessíveis apenas aos membros do lar.
- **RNF-06** Resistir a ataques comuns sem sair do ar nem perder dados (SEG-01..12).
