import { useEffect, useState } from 'react';
import { ptBR } from '../i18n/pt-BR';
import { Icon } from '../theme/Icon';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

/** "Instalar app" for Chrome on Android: shown only while the browser says the app can be installed (docs/06). */
export function InstallButton() {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    /** Keeps the event so the install dialog opens from our own button instead of the browser's banner. */
    function handleBeforeInstall(event: Event) {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
    }
    /** Hides the button once the app is installed. */
    function handleInstalled() {
      setInstallEvent(null);
    }
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  if (installEvent === null) return null;
  return (
    <button
      type="button"
      onClick={() => void installEvent.prompt()}
      className="bg-icon-bg text-accent flex min-h-12 items-center justify-center gap-2 rounded-control px-6 font-bold"
    >
      <Icon name="add" className="size-5" />
      {ptBR.pwa.install}
    </button>
  );
}
