import { useRegisterSW } from 'virtual:pwa-register/react';

/** Registers the service worker and reports when a new version is waiting (docs/06). */
export function useAppUpdate(): { updateAvailable: boolean; update: () => void } {
  const {
    needRefresh: [updateAvailable],
    updateServiceWorker,
  } = useRegisterSW();
  return { updateAvailable, update: () => void updateServiceWorker(true) };
}
