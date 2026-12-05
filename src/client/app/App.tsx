import { ptBR } from '../i18n/pt-BR';

interface AppProps {
  appName: string;
}

/** Phase 1a placeholder page: proves the build, deploy and config pipeline end to end. */
export function App({ appName }: AppProps) {
  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="text-2xl font-semibold">{appName}</h1>
      <p className="mt-2">{ptBR.hello.ready}</p>
    </main>
  );
}
