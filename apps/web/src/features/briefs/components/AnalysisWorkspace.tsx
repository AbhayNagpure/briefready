import { useState } from 'react';

import type {
  AnalyzeResponse,
  ClarificationAnswer,
} from '../../../lib/briefs-api';
import type { Theme } from '../../../lib/theme';
import { useEditableAnalysis } from '../useEditableAnalysis';
import { BriefReadyHeader } from './BriefReadyHeader';
import { DiscardChangesDialog } from './DiscardChangesDialog';
import { OutputEditor } from './OutputEditor';
import { RequirementsPanel } from './RequirementsPanel';

type AnalysisWorkspaceProps = {
  analysis: AnalyzeResponse;
  clarificationError: string | null;
  isClarifying: boolean;
  onClarify: (answers: ClarificationAnswer[]) => Promise<boolean>;
  onStartNew: () => void;
  onThemeToggle: () => void;
  theme: Theme;
};

export function AnalysisWorkspace({
  analysis,
  clarificationError,
  isClarifying,
  onClarify,
  onStartNew,
  onThemeToggle,
  theme,
}: AnalysisWorkspaceProps) {
  const [isDiscardDialogOpen, setIsDiscardDialogOpen] = useState(false);
  const editor = useEditableAnalysis(analysis);

  const handleStartNew = () => {
    if (editor.isDirty) {
      setIsDiscardDialogOpen(true);
      return;
    }

    onStartNew();
  };

  return (
    <div className="analysis-page min-h-screen bg-background text-foreground">
      <BriefReadyHeader
        onStartNew={handleStartNew}
        onThemeToggle={onThemeToggle}
        theme={theme}
      />
      <main className="mx-auto grid w-full max-w-[1440px] grid-cols-1 items-start gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(19rem,0.72fr)_minmax(0,1.28fr)] lg:px-8 lg:py-8">
        <OutputEditor
          analysis={analysis}
          clarificationError={clarificationError}
          editor={editor}
          isClarifying={isClarifying}
          onClarify={onClarify}
        />
        <RequirementsPanel
          originalRequest={analysis.originalRequest}
          requirements={analysis.requirements}
        />
      </main>
      <DiscardChangesDialog
        isOpen={isDiscardDialogOpen}
        onCancel={() => setIsDiscardDialogOpen(false)}
        onConfirm={() => {
          setIsDiscardDialogOpen(false);
          onStartNew();
        }}
      />
    </div>
  );
}
