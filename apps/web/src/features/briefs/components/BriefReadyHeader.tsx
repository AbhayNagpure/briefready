import { FileText, RotateCcw } from 'lucide-react';

import { Button } from '../../../components/ui/Button';

type BriefReadyHeaderProps = {
  onStartNew?: () => void;
};

export function BriefReadyHeader({ onStartNew }: BriefReadyHeaderProps) {
  return (
    <header className="border-b border-border bg-background">
      <div className="mx-auto flex h-16 w-full max-w-screen-2xl items-center justify-between px-6 sm:px-8">
        <div className="flex items-center gap-2">
          <FileText
            aria-hidden="true"
            className="size-4 text-text-muted"
            strokeWidth={1.5}
          />
          <span className="text-lg font-medium leading-none">BriefReady</span>
        </div>

        {onStartNew ? (
          <Button variant="secondary" onClick={onStartNew}>
            <RotateCcw aria-hidden="true" />
            New brief
          </Button>
        ) : null}
      </div>
    </header>
  );
}
