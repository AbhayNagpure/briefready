import { useState } from 'react';

import type {
  AnalyzeResponse,
  ClarificationQuestion,
  InterviewSnapshot,
  ReadinessAssessment,
  ScopeNegotiation,
} from '../../../lib/briefs-api';
import type { ContentLanguage } from '../../../lib/language';
import type { Theme } from '../../../lib/theme';
import type {
  EditableAnalysisDraft,
  ProjectDraftSaveStatus,
  ScopeNegotiationDraft,
} from '../draft-storage';
import { useEditableAnalysis } from '../useEditableAnalysis';
import type { ScopePriorityAssignments } from '../output-formatters';
import type { EditableAcceptanceCriterion } from '../readiness-state';
import { BriefReadyHeader } from './BriefReadyHeader';
import { DiscardChangesDialog } from './DiscardChangesDialog';
import { OutputEditor } from './OutputEditor';
import { RequirementsPanel } from './RequirementsPanel';

type AnalysisWorkspaceProps = {
  analysis: AnalyzeResponse;
  clarificationError: string | null;
  draftSaveStatus: ProjectDraftSaveStatus;
  editableAnalysis: EditableAnalysisDraft | null;
  interviewSnapshot: InterviewSnapshot | null;
  isApplyingScope: boolean;
  isApprovingReadiness: boolean;
  isAssessingReadiness: boolean;
  isClarifying: boolean;
  isNegotiatingScope: boolean;
  language: ContentLanguage;
  onInterviewAccept: () => Promise<boolean>;
  onInterviewAnswer: (answer: string) => Promise<boolean>;
  onInterviewFinish: () => Promise<boolean>;
  onResolveBlockingQuestion: (
    question: ClarificationQuestion,
    answer: string,
  ) => Promise<boolean>;
  onInterviewResume: () => Promise<boolean>;
  onInterviewSkip: () => Promise<boolean>;
  onInterviewStart: () => Promise<boolean>;
  onApproveScope: (
    proposalId: string,
    priorities: ScopePriorityAssignments,
  ) => Promise<boolean>;
  onApproveReadiness: () => Promise<boolean>;
  onGenerateReadiness: () => Promise<boolean>;
  onGenerateScopeOptions: () => Promise<boolean>;
  onLanguageChange: (language: ContentLanguage) => void;
  onEditableAnalysisChange: (draft: EditableAnalysisDraft) => void;
  onScopeDraftChange: (draft: ScopeNegotiationDraft) => void;
  onStartNew: () => void;
  onThemeToggle: () => void;
  onUpdateReadinessCriterion: (criterionId: string, statement: string) => void;
  readinessAssessment: ReadinessAssessment | null;
  readinessCriteria: readonly EditableAcceptanceCriterion[];
  readinessError: string | null;
  hasReadinessEdits: boolean;
  scopeNegotiation: ScopeNegotiation | null;
  scopeDraft: ScopeNegotiationDraft | null;
  scopeNegotiationError: string | null;
  theme: Theme;
};

export function AnalysisWorkspace({
  analysis,
  clarificationError,
  draftSaveStatus,
  editableAnalysis,
  interviewSnapshot,
  isApplyingScope,
  isApprovingReadiness,
  isAssessingReadiness,
  isClarifying,
  isNegotiatingScope,
  language,
  onInterviewAccept,
  onInterviewAnswer,
  onInterviewFinish,
  onResolveBlockingQuestion,
  onInterviewResume,
  onInterviewSkip,
  onInterviewStart,
  onApproveScope,
  onApproveReadiness,
  onGenerateReadiness,
  onGenerateScopeOptions,
  onLanguageChange,
  onEditableAnalysisChange,
  onScopeDraftChange,
  onStartNew,
  onThemeToggle,
  onUpdateReadinessCriterion,
  readinessAssessment,
  readinessCriteria,
  readinessError,
  hasReadinessEdits,
  scopeNegotiation,
  scopeDraft,
  scopeNegotiationError,
  theme,
}: AnalysisWorkspaceProps) {
  const [isDiscardDialogOpen, setIsDiscardDialogOpen] = useState(false);
  const editor = useEditableAnalysis(
    analysis,
    editableAnalysis,
    onEditableAnalysisChange,
  );

  const handleStartNew = () => {
    setIsDiscardDialogOpen(true);
  };

  return (
    <div className="analysis-page min-h-screen bg-background text-foreground">
      <BriefReadyHeader
        language={language}
        onLanguageChange={onLanguageChange}
        onStartNew={handleStartNew}
        onThemeToggle={onThemeToggle}
        startNewConfirmation={
          <DiscardChangesDialog
            isOpen={isDiscardDialogOpen}
            language={language}
            onCancel={() => setIsDiscardDialogOpen(false)}
            onConfirm={() => {
              setIsDiscardDialogOpen(false);
              onStartNew();
            }}
          />
        }
        theme={theme}
      />
      <main className="mx-auto grid w-full max-w-[1440px] grid-cols-1 items-start gap-5 px-4 py-5 sm:px-6 sm:py-6 lg:grid-cols-[minmax(19rem,0.72fr)_minmax(0,1.28fr)] lg:px-6">
        <RequirementsPanel
          contentLanguage={analysis.language}
          originalRequest={analysis.originalRequest}
          language={language}
          requirements={analysis.requirements}
        />
        <OutputEditor
          analysis={analysis}
          clarificationError={clarificationError}
          draftSaveStatus={draftSaveStatus}
          editor={editor}
          interviewSnapshot={interviewSnapshot}
          isApplyingScope={isApplyingScope}
          isApprovingReadiness={isApprovingReadiness}
          isAssessingReadiness={isAssessingReadiness}
          isClarifying={isClarifying}
          isNegotiatingScope={isNegotiatingScope}
          language={language}
          onApproveScope={onApproveScope}
          onApproveReadiness={onApproveReadiness}
          onGenerateReadiness={onGenerateReadiness}
          onGenerateScopeOptions={onGenerateScopeOptions}
          onInterviewAccept={onInterviewAccept}
          onInterviewAnswer={onInterviewAnswer}
          onInterviewFinish={onInterviewFinish}
          onResolveBlockingQuestion={onResolveBlockingQuestion}
          onInterviewResume={onInterviewResume}
          onInterviewSkip={onInterviewSkip}
          onInterviewStart={onInterviewStart}
          onUpdateReadinessCriterion={onUpdateReadinessCriterion}
          readinessAssessment={readinessAssessment}
          readinessCriteria={readinessCriteria}
          readinessError={readinessError}
          hasReadinessEdits={hasReadinessEdits}
          scopeNegotiation={scopeNegotiation}
          scopeDraft={scopeDraft}
          scopeNegotiationError={scopeNegotiationError}
          onScopeDraftChange={onScopeDraftChange}
        />
      </main>
    </div>
  );
}
