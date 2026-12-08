import { FilePlus2, X } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { Button } from '../../../components/ui/Button';
import { uiCopy, type ContentLanguage } from '../../../lib/language';

type DiscardChangesDialogProps = {
  isOpen: boolean;
  language: ContentLanguage;
  onCancel: () => void;
  onConfirm: () => void;
};

export function DiscardChangesDialog({
  isOpen,
  language,
  onCancel,
  onConfirm,
}: DiscardChangesDialogProps) {
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const previouslyFocusedElement = document.activeElement;
    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    cancelButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
        return;
      }

      if (event.key !== 'Tab' || dialogRef.current === null) {
        return;
      }

      const focusableElements = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      );
      const firstElement = focusableElements[0];
      const lastElement = focusableElements.at(-1);

      if (firstElement === undefined || lastElement === undefined) {
        return;
      }

      if (
        event.shiftKey &&
        (document.activeElement === firstElement ||
          !dialogRef.current.contains(document.activeElement))
      ) {
        event.preventDefault();
        lastElement.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === lastElement ||
          !dialogRef.current.contains(document.activeElement))
      ) {
        event.preventDefault();
        firstElement.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousBodyOverflow;
      if (previouslyFocusedElement instanceof HTMLElement) {
        previouslyFocusedElement.focus();
      }
    };
  }, [isOpen, onCancel]);

  if (!isOpen) {
    return null;
  }

  const copy = uiCopy[language].dialog;

  return (
    <>
      <div
        className="discard-dialog-backdrop fixed inset-0 z-20"
        role="presentation"
        onMouseDown={onCancel}
      />
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="discard-dialog-title"
        aria-describedby="discard-dialog-description"
        className="discard-dialog-panel absolute -right-12 top-[calc(100%+0.75rem)] z-30 w-[min(20rem,calc(100vw-2rem))] rounded-xl border border-border-strong bg-surface p-4 text-foreground shadow-control sm:right-0"
      >
        <div className="flex items-center gap-2 pr-8">
          <FilePlus2
            aria-hidden="true"
            className="size-4 shrink-0 text-accent"
            strokeWidth={1.6}
          />
          <h2 id="discard-dialog-title" className="text-sm font-medium">
            {copy.title}
          </h2>
          <Button
            variant="secondary"
            className="absolute right-3 top-3 size-8 px-0 text-text-secondary"
            aria-label={copy.close}
            title={copy.close}
            onClick={onCancel}
          >
            <X aria-hidden="true" />
          </Button>
        </div>

        <p
          id="discard-dialog-description"
          className="mt-2 text-xs leading-5 text-text-secondary"
        >
          {copy.description}
        </p>

        <div className="mt-4 flex justify-end gap-2">
          <Button
            ref={cancelButtonRef}
            variant="secondary"
            className="h-9 px-3 text-xs"
            onClick={onCancel}
          >
            {copy.keepEditing}
          </Button>
          <Button className="h-9 px-3 text-xs" onClick={onConfirm}>
            {copy.newBrief}
          </Button>
        </div>
      </section>
    </>
  );
}
