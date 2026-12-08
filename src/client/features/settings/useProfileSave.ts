import { useCallback, useState } from 'react';
import { ptBR } from '../../i18n/pt-BR';
import { updateProfile, type ProfilePatch } from '../../lib/api/profile';
import { useAuth } from '../auth/AuthProvider';

export interface SaveMessage {
  kind: 'saved' | 'error';
  text: string;
}

/** Saves profile changes and keeps the message to show; on success the app takes in the updated member (AUTH-04, TEMA-01). */
export function useProfileSave() {
  const { replaceMe } = useAuth();
  const [message, setMessage] = useState<SaveMessage | null>(null);
  const [saving, setSaving] = useState(false);

  const save = useCallback(
    async (patch: ProfilePatch) => {
      setSaving(true);
      setMessage(null);
      const outcome = await updateProfile(patch);
      setSaving(false);
      if (outcome.kind === 'ok') {
        replaceMe(outcome.me);
        setMessage({ kind: 'saved', text: ptBR.settings.saved });
        return;
      }
      const text = {
        'color-taken': ptBR.settings.colorTaken,
        invalid: ptBR.settings.saveFailed,
        offline: ptBR.settings.saveOffline,
      }[outcome.kind];
      setMessage({ kind: 'error', text });
    },
    [replaceMe],
  );

  return { save, saving, message };
}
