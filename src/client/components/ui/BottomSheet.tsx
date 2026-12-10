import type { FormEvent, ReactNode } from 'react';

interface BottomSheetProps {
  /** Heading and accessible name of the dialog. */
  title: string;
  onSubmit: (event: FormEvent) => void;
  children: ReactNode;
}

/** A form that slides over the bottom of the screen; the fields validate themselves, so the browser does not. */
export function BottomSheet({ title, onSubmit, children }: BottomSheetProps) {
  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/40">
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        noValidate
        onSubmit={onSubmit}
        className="bg-surface rounded-card flex max-h-dvh w-full max-w-md flex-col gap-3 overflow-y-auto p-5"
      >
        <h3 className="font-heading text-lg font-semibold">{title}</h3>
        {children}
      </form>
    </div>
  );
}
