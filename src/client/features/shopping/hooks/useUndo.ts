import { useCallback, useEffect, useRef, useState } from 'react';
import { UNDO_WINDOW_MS } from '../../../../shared/sync-limits';

/** A message with an undo, shown for the undo window (COMP-05, COMP-11). */
export interface UndoOffer {
  message: string;
  /** Absent when the message is only information (the undo window already ended). */
  undo?: () => void;
}

/** Holds the current undo offer and removes it when the 5-second window ends. */
export function useUndo(): {
  offer: UndoOffer | null;
  show: (offer: UndoOffer) => void;
  close: () => void;
} {
  const [offer, setOffer] = useState<UndoOffer | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const close = useCallback(() => {
    clearTimeout(timer.current);
    setOffer(null);
  }, []);
  const show = useCallback((next: UndoOffer) => {
    clearTimeout(timer.current);
    setOffer(next);
    timer.current = setTimeout(() => setOffer(null), UNDO_WINDOW_MS);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return { offer, show, close };
}
