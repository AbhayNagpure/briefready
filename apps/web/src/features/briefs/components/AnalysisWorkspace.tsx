import type { AnalyzeResponse } from '../../../lib/briefs-api';
import { useEditableAnalysis } from '../useEditableAnalysis';
import { BriefReadyHeader } from './BriefReadyHeader';
import { OutputEditor } from './OutputEditor';
import { RequirementsPanel } from './RequirementsPanel';

type AnalysisWorkspaceProps = {
  analysis: AnalyzeResponse;
  onStartNew: () => void;
};

export function AnalysisWorkspace({
  analysis,
  onStartNew,
}: AnalysisWorkspaceProps) {
  const editor = useEditableAnalysis(analysis);

  const handleStartNew = () => {
    if (
      editor.isDirty &&
      !window.confirm(
        'Start a new brief? Your edits to this analysis will be discarded.',
      )
    ) {
      return;
    }

    onStartNew();
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <BriefReadyHeader onStartNew={handleStartNew} />
      <main className="mx-auto grid w-full max-w-screen-2xl grid-cols-1 lg:grid-cols-[minmax(20rem,0.78fr)_minmax(0,1.22fr)]">
        <RequirementsPanel
          originalRequest={analysis.originalRequest}
          requirements={analysis.requirements}
        />
        <OutputEditor analysis={analysis} editor={editor} />
      </main>
    </div>
  );
}
