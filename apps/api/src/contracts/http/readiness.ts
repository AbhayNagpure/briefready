import { z } from 'zod';

import { analyzeResponseSchema, type AnalyzeResponse } from './analyze.js';
import {
  acceptanceCriterionSchema,
  analysisFingerprintSchema,
  type Deliverable,
  type ScopePriority,
} from './brief.js';
import { identifierSchema } from './common.js';

export const readinessDecisionClassificationSchema = z.enum([
  'blocking',
  'non_blocking',
]);

export const readinessStatusSchema = z.enum([
  'blocked',
  'needs_acceptance_review',
  'ready_to_start',
]);

export const readinessDecisionSchema = z
  .object({
    requirementId: identifierSchema,
    classification: readinessDecisionClassificationSchema,
  })
  .strict();

export const readinessAssessmentSchema = z
  .object({
    analysisFingerprint: analysisFingerprintSchema,
    status: readinessStatusSchema,
    unresolvedDecisions: z.array(readinessDecisionSchema),
    acceptanceCriteria: z.array(acceptanceCriterionSchema).max(100),
    acceptanceCriteriaApproved: z.boolean(),
  })
  .strict()
  .superRefine((assessment, context) => {
    const requirementIds = new Set<string>();
    assessment.unresolvedDecisions.forEach(({ requirementId }, index) => {
      if (requirementIds.has(requirementId)) {
        context.addIssue({
          code: 'custom',
          message: 'Readiness decision requirement IDs must be unique',
          path: ['unresolvedDecisions', index, 'requirementId'],
        });
      }
      requirementIds.add(requirementId);
    });

    const criterionIds = new Set<string>();
    assessment.acceptanceCriteria.forEach(({ id }, index) => {
      if (criterionIds.has(id)) {
        context.addIssue({
          code: 'custom',
          message: 'Acceptance criterion IDs must be unique',
          path: ['acceptanceCriteria', index, 'id'],
        });
      }
      criterionIds.add(id);
    });
  });

const deliverableScopePriority = (
  analysis: AnalyzeResponse,
  deliverable: Deliverable,
): ScopePriority | 'mixed' | undefined => {
  if (analysis.scopeOverlay === undefined) {
    return undefined;
  }

  const prioritiesByRequirementId = new Map(
    analysis.scopeOverlay.priorities.map(({ requirementId, priority }) => [
      requirementId,
      priority,
    ]),
  );
  const priorities = new Set(
    deliverable.requirementIds.flatMap((requirementId) => {
      const priority = prioritiesByRequirementId.get(requirementId);
      return priority === undefined ? [] : [priority];
    }),
  );

  if (priorities.size > 1) {
    return 'mixed';
  }

  return priorities.values().next().value;
};

export const inScopeDeliverablesFor = (
  analysis: AnalyzeResponse,
): Deliverable[] =>
  analysis.deliverables.filter((deliverable) => {
    const priority = deliverableScopePriority(analysis, deliverable);
    return priority !== 'deferred' && priority !== 'mixed';
  });

const addScopeConsistencyIssues = (
  analysis: AnalyzeResponse,
  context: z.RefinementCtx,
): void => {
  analysis.deliverables.forEach((deliverable, index) => {
    if (deliverableScopePriority(analysis, deliverable) === 'mixed') {
      context.addIssue({
        code: 'custom',
        message:
          'Requirements backing the same deliverable must share one scope priority',
        path: ['analysis', 'deliverables', index, 'requirementIds'],
      });
    }
  });

  if (inScopeDeliverablesFor(analysis).length > 100) {
    context.addIssue({
      code: 'custom',
      message: 'A readiness assessment supports at most 100 deliverables',
      path: ['analysis', 'deliverables'],
    });
  }
};

const expectedDecisionClassification = (
  analysis: AnalyzeResponse,
  requirementId: string,
): z.infer<typeof readinessDecisionClassificationSchema> => {
  const relatedQuestions = analysis.clarificationQuestions.filter(
    ({ requirementIds }) => requirementIds.includes(requirementId),
  );

  return relatedQuestions.length === 0 ||
    relatedQuestions.some(({ priority }) => priority === 'high')
    ? 'blocking'
    : 'non_blocking';
};

const addCriterionCoverageIssues = (
  analysis: AnalyzeResponse,
  criteria: readonly z.infer<typeof acceptanceCriterionSchema>[],
  context: z.RefinementCtx,
  path: readonly PropertyKey[],
): void => {
  const inScopeDeliverableIds = new Set(
    inScopeDeliverablesFor(analysis).map(({ id }) => id),
  );
  const coveredDeliverableIds = new Set<string>();
  const criterionIds = new Set<string>();

  criteria.forEach(({ id, deliverableId }, index) => {
    if (criterionIds.has(id)) {
      context.addIssue({
        code: 'custom',
        message: 'Acceptance criterion IDs must be unique',
        path: [...path, index, 'id'],
      });
    }
    criterionIds.add(id);

    if (!inScopeDeliverableIds.has(deliverableId)) {
      context.addIssue({
        code: 'custom',
        message: 'Acceptance criteria must reference an in-scope deliverable',
        path: [...path, index, 'deliverableId'],
      });
    }
    coveredDeliverableIds.add(deliverableId);
  });

  for (const deliverableId of inScopeDeliverableIds) {
    if (!coveredDeliverableIds.has(deliverableId)) {
      context.addIssue({
        code: 'custom',
        message: 'Acceptance criteria must cover every in-scope deliverable',
        path: [...path],
      });
    }
  }
};

const addAssessmentReferenceIssues = (
  analysis: AnalyzeResponse,
  assessment: z.infer<typeof readinessAssessmentSchema>,
  context: z.RefinementCtx,
): void => {
  const unresolvedRequirements = analysis.requirements.filter(
    ({ status }) => status !== 'confirmed',
  );
  const unresolvedRequirementIds = new Set(
    unresolvedRequirements.map(({ id }) => id),
  );
  const assessedRequirementIds = new Set<string>();

  assessment.unresolvedDecisions.forEach((decision, index) => {
    if (!unresolvedRequirementIds.has(decision.requirementId)) {
      context.addIssue({
        code: 'custom',
        message: 'Readiness decisions must reference unresolved requirements',
        path: ['assessment', 'unresolvedDecisions', index, 'requirementId'],
      });
    }
    if (
      decision.classification !==
      expectedDecisionClassification(analysis, decision.requirementId)
    ) {
      context.addIssue({
        code: 'custom',
        message:
          'Readiness decision classification must match question priority',
        path: ['assessment', 'unresolvedDecisions', index, 'classification'],
      });
    }
    assessedRequirementIds.add(decision.requirementId);
  });

  for (const requirement of unresolvedRequirements) {
    if (!assessedRequirementIds.has(requirement.id)) {
      context.addIssue({
        code: 'custom',
        message: 'Every unresolved requirement must be classified',
        path: ['assessment', 'unresolvedDecisions'],
      });
    }
  }

  addCriterionCoverageIssues(analysis, assessment.acceptanceCriteria, context, [
    'assessment',
    'acceptanceCriteria',
  ]);

  const hasBlockers = assessment.unresolvedDecisions.some(
    ({ classification }) => classification === 'blocking',
  );
  const expectedStatus = hasBlockers
    ? 'blocked'
    : assessment.acceptanceCriteriaApproved
      ? 'ready_to_start'
      : 'needs_acceptance_review';

  if (assessment.status !== expectedStatus) {
    context.addIssue({
      code: 'custom',
      message: 'Readiness status does not match the current assessment',
      path: ['assessment', 'status'],
    });
  }

  const overlay = analysis.readinessOverlay;
  if (assessment.acceptanceCriteriaApproved !== (overlay !== undefined)) {
    context.addIssue({
      code: 'custom',
      message: 'Acceptance approval must match the analysis overlay',
      path: ['assessment', 'acceptanceCriteriaApproved'],
    });
  } else if (
    overlay !== undefined &&
    JSON.stringify(overlay.criteria) !==
      JSON.stringify(assessment.acceptanceCriteria)
  ) {
    context.addIssue({
      code: 'custom',
      message: 'Approved criteria must match the analysis overlay',
      path: ['assessment', 'acceptanceCriteria'],
    });
  }
};

export const readinessRequestSchema = z
  .object({ analysis: analyzeResponseSchema })
  .strict()
  .superRefine(({ analysis }, context) => {
    addScopeConsistencyIssues(analysis, context);
  });

export const readinessResponseSchema = readinessAssessmentSchema;

export const readinessForAnalysisSchema = z
  .object({
    analysis: analyzeResponseSchema,
    assessment: readinessAssessmentSchema,
  })
  .strict()
  .superRefine(({ analysis, assessment }, context) => {
    addScopeConsistencyIssues(analysis, context);
    addAssessmentReferenceIssues(analysis, assessment, context);
  });

export const readinessApprovalRequestSchema = z
  .object({
    analysis: analyzeResponseSchema,
    assessment: readinessAssessmentSchema,
    criteria: z.array(acceptanceCriterionSchema).max(100),
    action: z.object({ type: z.literal('approve') }).strict(),
  })
  .strict()
  .superRefine((request, context) => {
    addScopeConsistencyIssues(request.analysis, context);
    addAssessmentReferenceIssues(request.analysis, request.assessment, context);
    addCriterionCoverageIssues(request.analysis, request.criteria, context, [
      'criteria',
    ]);
  });

export const readinessApprovalResponseSchema = readinessForAnalysisSchema;

export type ReadinessDecisionClassification = z.infer<
  typeof readinessDecisionClassificationSchema
>;
export type ReadinessStatus = z.infer<typeof readinessStatusSchema>;
export type ReadinessDecision = z.infer<typeof readinessDecisionSchema>;
export type ReadinessAssessment = z.infer<typeof readinessAssessmentSchema>;
export type ReadinessRequest = z.infer<typeof readinessRequestSchema>;
export type ReadinessApprovalRequest = z.infer<
  typeof readinessApprovalRequestSchema
>;
export type ReadinessApprovalResponse = z.infer<
  typeof readinessApprovalResponseSchema
>;
