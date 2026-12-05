# Runbook — Site sob ataque

> Objetivo: manter o app utilizável e os dados íntegros. Lembre que o app funciona offline (SEG-08): mesmo com a API fora do ar, os dois continuam registrando, e nada se perde. Não há pressa que justifique apagar dados ou desligar proteções.

## Sinais
- E-mail "HTTP DDoS Attack Alerter" da Cloudflare.
- O app mostra "offline" por muito tempo com internet funcionando.
- No painel: pico de requisições em Workers › Analytics ou em Security › Events.

## 1. Entender (5 minutos)
1. Painel da Cloudflare › Security › Events: de onde vêm (países, IPs, ASNs) e para qual caminho (`/api/auth/login`, `/api/sync`, outro).
2. Workers › Analytics: quantas requisições no dia (o limite grátis é 100 mil; zera à meia-noite UTC, 21h em São Paulo).
3. D1 › Métricas: linhas lidas e escritas no dia.
Não copie IPs, e-mails ou dados do ataque para issues, commits ou PRs do repositório público (regra de dados sensíveis).

## 2. Conter (sem quebrar o app instalado)
Em ordem, do mais leve ao mais forte:
1. **Endurecer a regra de rate limiting** em `/api/*` (Security › WAF › Rate limiting): baixar o limite por IP.
2. **Regra personalizada de bloqueio** (Security › WAF › Custom rules, grátis): bloquear os IPs, ASNs ou países de origem do ataque, só para `/api/*`. Se o ataque vier de fora do Brasil e vocês estiverem no Brasil, bloquear `/api/*` para fora do Brasil temporariamente é uma opção (lembre de desfazer antes de viajar).
3. **Evitar o modo "I'm Under Attack"**: ele mostra um desafio no navegador e pode quebrar as chamadas da API feitas pelo app instalado. Use só se o próprio carregamento da página estiver fora do ar, e por pouco tempo.
4. Se a cota diária do Workers ou do D1 já acabou: não há o que fazer até a meia-noite UTC. O app segue offline; a fila é enviada quando a cota voltar.

## 3. Depois
1. Conferir que os dois aparelhos sincronizaram e que os saldos batem.
2. Conferir se houve login suspeito: sessões novas em `sessions` (via `wrangler d1 execute`, na máquina do dono). Na dúvida, trocar as senhas e encerrar todas as sessões (`scripts/disable-user.ts` e reativar, ou troca de senha).
3. Desfazer bloqueios temporários que atrapalhem o uso normal.
4. Se o ataque explorou uma falha: escrever o teste que a reproduz (SEG-xx), corrigir, e atualizar `07-autenticacao-e-seguranca.md`.
5. Registrar abaixo, **sem dados pessoais nem IPs**.

## Registro
| Data | O que aconteceu | O que foi feito |
|---|---|---|
| | | |
