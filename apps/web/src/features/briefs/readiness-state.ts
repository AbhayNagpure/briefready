import type {
  ReadinessAssessment,
  ReadinessApprovalRequest,
} from '../../lib/briefs-api';

export type EditableAcceptanceCriterion =
  ReadinessApprovalRequest['criteria'][number];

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
