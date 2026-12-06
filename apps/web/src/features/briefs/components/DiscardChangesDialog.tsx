import { useEffect, useRef } from 'react';

import { Button } from '../../../components/ui/Button';

type DiscardChangesDialogProps = {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export function DiscardChangesDialog({
  isOpen,
  onCancel,
  onConfirm,
}: DiscardChangesDialogProps) {
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const previouslyFocusedElement = document.activeElement;
    cancelButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCancel();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (previouslyFocusedElement instanceof HTMLElement) {
        previouslyFocusedElement.focus();
      }
    };
  }, [isOpen, onCancel]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 px-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="discard-dialog-title"
        aria-describedby="discard-dialog-description"
        className="w-full max-w-md rounded-xl border border-border bg-surface p-6 text-foreground shadow-control"
      >
        <h2 id="discard-dialog-title" className="text-lg font-medium">
          Start a new brief?
        </h2>
        <p
          id="discard-dialog-description"
          className="mt-2 text-sm leading-6 text-text-secondary"
        >
          Your edits to this analysis will be discarded.
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <Button ref={cancelButtonRef} variant="secondary" onClick={onCancel}>
            Keep editing
          </Button>
          <Button onClick={onConfirm}>New brief</Button>
        </div>
      </section>
    </div>
  );
}
