/** UI strings (pt-BR), centralised so no text is hard-coded in components (GER-01). */
export const ptBR = {
  common: {
    loading: 'Carregando…',
    comingSoon: 'Esta área chega nas próximas fases.',
  },
  connection: {
    unreachable: 'Sem conexão com o servidor.',
    retry: 'Tentar de novo',
  },
  login: {
    email: 'E-mail',
    password: 'Senha',
    submit: 'Entrar',
    sending: 'Entrando…',
    invalid: 'E-mail ou senha incorretos.',
    busy: 'Muitas tentativas. Aguarde alguns segundos e tente de novo.',
    offline: 'Sem conexão. Conecte-se para entrar.',
  },
  changePassword: {
    title: 'Crie sua senha',
    hint: 'A senha temporária vale só para o primeiro acesso. Escolha uma senha com pelo menos 12 caracteres; uma frase funciona bem.',
    current: 'Senha atual (temporária)',
    next: 'Nova senha',
    repeat: 'Repita a nova senha',
    submit: 'Salvar senha',
    tooShort: 'Use pelo menos 12 caracteres.',
    mismatch: 'As senhas não conferem.',
    wrongCurrent: 'A senha atual está incorreta.',
    failed: 'Não foi possível salvar a senha. Tente de novo.',
    offline: 'Sem conexão. Conecte-se para trocar a senha.',
  },
  nav: {
    label: 'Principal',
    home: 'Início',
    finances: 'Finanças',
    shopping: 'Compras',
    chores: 'Afazeres',
    settings: 'Configurações',
  },
  home: {
    greeting: 'Olá,',
  },
  pwa: {
    updateAvailable: 'Nova versão disponível.',
    update: 'Atualizar',
    install: 'Instalar app',
  },
  settings: {
    signOut: 'Sair',
    signedInAs: 'Você entrou como',
  },
} as const;
