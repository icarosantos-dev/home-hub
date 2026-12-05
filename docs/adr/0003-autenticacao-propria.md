# ADR-0003 — Autenticação própria mínima

**Status:** Aceita

## Contexto
Só 2 usuários, sem cadastro público, precisa funcionar bem como PWA instalado (Android) e offline.

## Decisão
E-mail + senha com PBKDF2 (WebCrypto), sessão opaca guardada em D1, cookie HttpOnly de 30 dias deslizante. Sem cadastro e sem convites: contas criadas só pelo dono via script com senha temporária (troca obrigatória no primeiro login). Detalhes em `07-autenticacao-e-seguranca.md`.

## Alternativas
- **Cloudflare Access (Zero Trust, grátis até 50 usuários):** zero código e login com Google; porém o redirecionamento de login do Access quebra o PWA instalado/offline quando o token expira, e ainda seria preciso mapear usuário → tema.
- **Login com Google (OAuth) próprio:** sem senha para lembrar; mais código e dependência de conta Google; pode vir depois como opção extra.
- **Biblioteca (Better Auth, Lucia...):** mais recursos do que precisamos; o necessário cabe em ~200 linhas testadas.

## Consequências
- Responsabilidade de implementar corretamente (testes obrigatórios para hash, sessão, rate limit).
- Sem "esqueci minha senha" por e-mail na v1: redefinição via script.
