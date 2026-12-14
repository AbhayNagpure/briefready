import type {
  AnalyzeResponse,
  ClarificationQuestion,
  ReadinessAssessment,
  ReadinessApprovalRequest,
} from '../../lib/briefs-api';

export type EditableAcceptanceCriterion =
  ReadinessApprovalRequest['criteria'][number];

export const retainApplicableEditedCriterionIds = (
  current: readonly EditableAcceptanceCriterion[],
  incoming: readonly EditableAcceptanceCriterion[],
  editedIds: ReadonlySet<string>,
): Set<string> => {
  if (current.length === 0 || editedIds.size === 0) {
    return new Set();
  }

  const currentById = new Map(
    current.map((criterion) => [criterion.id, criterion]),
  );
  const incomingById = new Map(
    incoming.map((criterion) => [criterion.id, criterion]),
  );

  return new Set(
    [...editedIds].filter((id) => {
      const previous = currentById.get(id);
      const next = incomingById.get(id);
      return (
        previous !== undefined &&
        next !== undefined &&
        previous.deliverableId === next.deliverableId
      );
    }),
  );
};

export const reconcileAcceptanceCriteria = (
  current: readonly EditableAcceptanceCriterion[],
  incoming: readonly EditableAcceptanceCriterion[],
  editedIds: ReadonlySet<string>,
): EditableAcceptanceCriterion[] => {
  const currentById = new Map(
    current.map((criterion) => [criterion.id, criterion]),
  );

  return incoming.map((criterion) => {
    const edited = currentById.get(criterion.id);
    return editedIds.has(criterion.id) &&
      edited?.deliverableId === criterion.deliverableId
      ? { ...criterion, statement: edited.statement }
      : criterion;
  });
};

export const reconcileReadinessAfterAnalysisUpdateState = ({
  readinessOverlay,
  currentAssessment,
  currentCriteria,
  editedIds,
}: {
  readinessOverlay: ReadinessApprovalRequest['analysis']['readinessOverlay'];
  currentAssessment: ReadinessAssessment | null;
  currentCriteria: readonly EditableAcceptanceCriterion[];
  editedIds: ReadonlySet<string>;
}) => {
  if (
    readinessOverlay === undefined ||
    currentAssessment === null ||
    currentAssessment.analysisFingerprint !==
      readinessOverlay.analysisFingerprint
  ) {
    return {
      assessment: null,
      criteria: [] as EditableAcceptanceCriterion[],
      editedIds: new Set<string>(),
    };
  }

  const retainedEditedIds = retainApplicableEditedCriterionIds(
    currentCriteria,
    readinessOverlay.criteria,
    editedIds,
  );

  return {
    assessment: {
      ...currentAssessment,
      acceptanceCriteria: readinessOverlay.criteria,
      acceptanceCriteriaApproved: true,
    },
    criteria: reconcileAcceptanceCriteria(
      currentCriteria,
      readinessOverlay.criteria,
      retainedEditedIds,
    ),
    editedIds: retainedEditedIds,
  };
};

export const applyGeneratedReadinessAssessment = ({
  nextAssessment,
  currentAssessment,
  currentCriteria,
  editedIds,
}: {
  nextAssessment: ReadinessAssessment;
  currentAssessment: ReadinessAssessment | null;
  currentCriteria: readonly EditableAcceptanceCriterion[];
  editedIds: ReadonlySet<string>;
}) => {
  const canPreserveEdits =
    currentAssessment !== null &&
    currentAssessment.analysisFingerprint ===
      nextAssessment.analysisFingerprint;
  const baseCriteria = canPreserveEdits ? currentCriteria : [];
  const baseEditedIds = canPreserveEdits ? editedIds : new Set<string>();
  const retainedEditedIds = retainApplicableEditedCriterionIds(
    baseCriteria,
    nextAssessment.acceptanceCriteria,
    baseEditedIds,
  );

  return {
    assessment: nextAssessment,
    criteria: reconcileAcceptanceCriteria(
      baseCriteria,
      nextAssessment.acceptanceCriteria,
      retainedEditedIds,
    ),
    editedIds: retainedEditedIds,
  };
};

export const partitionReadinessDecisions = (
  assessment: ReadinessAssessment,
) => ({
  blocking: assessment.unresolvedDecisions.filter(
    ({ classification }) => classification === 'blocking',
  ),
  nonBlocking: assessment.unresolvedDecisions.filter(
    ({ classification }) => classification === 'non_blocking',
  ),
});

export const displayedReadinessStatus = (
  assessment: ReadinessAssessment,
  hasUnapprovedEdits: boolean,
): ReadinessAssessment['status'] => {
  if (
    assessment.unresolvedDecisions.some(
      ({ classification }) => classification === 'blocking',
    )
  ) {
    return 'blocked';
  }

  return hasUnapprovedEdits ? 'needs_acceptance_review' : assessment.status;
};

export const blockingClarificationQuestions = (
  analysis: Pick<AnalyzeResponse, 'clarificationQuestions' | 'requirements'>,
  readinessAssessment: ReadinessAssessment | null,
): ClarificationQuestion[] => {
  const blockingRequirementIds = new Set(
    readinessAssessment !== null
      ? readinessAssessment.unresolvedDecisions
          .filter(({ classification }) => classification === 'blocking')
          .map(({ requirementId }) => requirementId)
      : analysis.requirements.flatMap((requirement) => {
          if (requirement.status === 'confirmed') {
            return [];
          }
          const hasHighPriorityQuestion = analysis.clarificationQuestions.some(
            (question) =>
              question.priority === 'high' &&
              question.requirementIds.includes(requirement.id),
          );
          return hasHighPriorityQuestion ? [requirement.id] : [];
        }),
  );

  return analysis.clarificationQuestions.filter((question) =>
    question.requirementIds.some((requirementId) =>
      blockingRequirementIds.has(requirementId),
    ),
  );
};
