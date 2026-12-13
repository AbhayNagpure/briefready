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
