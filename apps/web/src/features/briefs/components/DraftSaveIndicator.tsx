import { AlertCircle, CheckCircle2, LoaderCircle } from 'lucide-react';

import { uiCopy, type ContentLanguage } from '../../../lib/language';
import type { ProjectDraftSaveStatus } from '../draft-storage';

type DraftSaveIndicatorProps = {
  className?: string;
  language: ContentLanguage;
  status: ProjectDraftSaveStatus;
};

export function DraftSaveIndicator({
  className = '',
  language,
  status,
}: DraftSaveIndicatorProps) {
  if (status === 'idle') {
    return null;
  }

  const copy = uiCopy[language].draft;
  const presentation = {
    error: {
      className: 'text-negative',
      Icon: AlertCircle,
      label: copy.saveFailed,
    },
    saved: {
      className: 'text-text-secondary',
      Icon: CheckCircle2,
      label: copy.saved,
    },
    saving: {
      className: 'text-text-secondary',
      Icon: LoaderCircle,
      label: copy.saving,
    },
  }[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs ${presentation.className} ${className}`}
      role="status"
      aria-live="polite"
    >
      <presentation.Icon
        aria-hidden="true"
        className={`size-3.5 ${status === 'saving' ? 'animate-spin' : ''}`}
        strokeWidth={1.5}
      />
      {presentation.label}
    </span>
  );
}
