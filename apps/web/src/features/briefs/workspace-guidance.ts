import type {
  AnalyzeResponse,
  InterviewSnapshot,
  ReadinessAssessment,
} from '../../lib/briefs-api';
import { displayedReadinessStatus } from './readiness-state';
import type { ScopeNegotiationDraft } from './draft-storage';

type GuidanceState = {
  analysis: Pick<
    AnalyzeResponse,
    'deliverables' | 'clarificationQuestions' | 'scopeOverlay'
  >;
  interviewSnapshot: Pick<InterviewSnapshot, 'phase'> | null;
  readinessAssessment: ReadinessAssessment | null;
  hasReadinessEdits: boolean;
  scopeDraft: Pick<ScopeNegotiationDraft, 'status'> | null;
};

export type WorkspaceProgressStageId =
  'review' | 'questions' | 'scope' | 'readiness';

export type WorkspaceProgressStageStatus = 'completed' | 'current' | 'pending';

export type WorkspaceProgressStage = {
  id: WorkspaceProgressStageId;
  status: WorkspaceProgressStageStatus;
};

type ProgressState = GuidanceState & {
  analysis: GuidanceState['analysis'] &
    Pick<AnalyzeResponse, 'requirements' | 'readinessOverlay'>;
  interviewSnapshot:
    | (Pick<InterviewSnapshot, 'phase'> &
        Partial<Pick<InterviewSnapshot, 'answerHistory' | 'skippedDecisions'>>)
    | null;
};

const stageOrder: readonly WorkspaceProgressStageId[] = [
  'review',
  'questions',
  'scope',
  'readiness',
];

const currentStageForStep: Record<
  ReturnType<typeof recommendedWorkspaceStep>,
  WorkspaceProgressStageId | null
> = {
  brief: 'review',
  questions: 'questions',
  reviewAnswers: 'questions',
  scope: 'scope',
  agreement: 'scope',
  readiness: 'readiness',
  blockers: 'readiness',
  checklist: 'readiness',
  share: null,
};

// Navigation advice only: approval and readiness remain owned by their existing flows.
export function recommendedWorkspaceStep({
  analysis,
  interviewSnapshot,
  readinessAssessment,
  hasReadinessEdits,
  scopeDraft,
}: GuidanceState) {
  if (interviewSnapshot?.phase === 'asking') return 'questions';
  if (interviewSnapshot?.phase === 'reviewing') return 'reviewAnswers';

  const status =
    readinessAssessment === null
      ? null
      : displayedReadinessStatus(readinessAssessment, hasReadinessEdits);
  if (status === 'blocked') return 'blockers';
  if (scopeDraft?.status === 'awaiting') return 'agreement';

  if (readinessAssessment !== null) {
    if (
      status === 'needs_acceptance_review' ||
      !readinessAssessment.acceptanceCriteriaApproved
    ) {
      return 'checklist';
    }
    return 'share';
  }

  if (
    interviewSnapshot === null &&
    analysis.clarificationQuestions.length > 0
  ) {
    return 'questions';
  }
  if (analysis.deliverables.length === 0) return 'brief';
  if (analysis.scopeOverlay === undefined) return 'scope';
  return 'readiness';
}

export type WorkspaceSectionTarget = 'brief' | 'scope' | 'readiness';

export type WorkspaceStageAction =
  | { type: 'clarification' }
  | { type: 'section'; section: WorkspaceSectionTarget };

export function workspaceStageAction(
  stageId: WorkspaceProgressStageId,
  canOpenInterview: boolean,
): WorkspaceStageAction {
  switch (stageId) {
    case 'review':
      return { type: 'section', section: 'brief' };
    case 'questions':
      return canOpenInterview
        ? { type: 'clarification' }
        : { type: 'section', section: 'brief' };
    case 'scope':
      return { type: 'section', section: 'scope' };
    case 'readiness':
      return { type: 'section', section: 'readiness' };
  }
}

export function workspaceProgressStages(
  state: ProgressState,
): WorkspaceProgressStage[] {
  const step = recommendedWorkspaceStep(state);
  const {
    analysis,
    interviewSnapshot,
    readinessAssessment,
    hasReadinessEdits,
  } = state;

  const readinessCompleted =
    analysis.readinessOverlay !== undefined &&
    readinessAssessment !== null &&
    readinessAssessment.acceptanceCriteriaApproved &&
    displayedReadinessStatus(readinessAssessment, hasReadinessEdits) ===
      'ready_to_start';

  const allRequirementsResolved =
    analysis.requirements.length > 0 &&
    analysis.requirements.every(({ status }) => status === 'confirmed') &&
    analysis.clarificationQuestions.length === 0 &&
    interviewSnapshot?.phase !== 'asking' &&
    interviewSnapshot?.phase !== 'reviewing';

  const interviewCompletedAndReviewed =
    interviewSnapshot?.phase === 'complete' &&
    ((interviewSnapshot.answerHistory?.length ?? 0) > 0 ||
      (interviewSnapshot.skippedDecisions?.length ?? 0) > 0);

  const completed: Record<WorkspaceProgressStageId, boolean> = {
    review: step !== 'brief',
    questions: allRequirementsResolved || interviewCompletedAndReviewed,
    scope: analysis.scopeOverlay !== undefined,
    readiness: readinessCompleted,
  };

  const currentStage =
    step === 'share' && !readinessCompleted
      ? 'readiness'
      : currentStageForStep[step];

  return stageOrder.map((id) => ({
    id,
    status: completed[id]
      ? 'completed'
      : currentStage === id
        ? 'current'
        : 'pending',
  }));
}
