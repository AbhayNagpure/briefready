import { createHash } from 'node:crypto';

import {
  analyzeResponseSchema,
  type AnalyzeResponse,
} from '../../contracts/http/analyze.js';
import { approvedReadinessOverlaySchema } from '../../contracts/http/brief.js';
import type { Requirement } from '../../contracts/http/requirements.js';
import {
  readinessApprovalRequestSchema,
  readinessApprovalResponseSchema,
  readinessAssessmentSchema,
  type ReadinessApprovalRequest,
  type ReadinessApprovalResponse,
  type ReadinessAssessment,
  type ReadinessDecision,
} from '../../contracts/http/readiness.js';

export class StaleReadinessAssessmentError extends Error {
  readonly code = 'STALE_READINESS_ASSESSMENT';

  constructor() {
    super('The project changed after this readiness assessment was created.');
    this.name = 'StaleReadinessAssessmentError';
  }
}

const fingerprint = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

const requirementFingerprintValue = (requirement: Requirement) => ({
  ...requirement,
  ...(requirement.status === 'missing'
    ? {}
    : {
        evidence: [...requirement.evidence].sort((left, right) =>
          JSON.stringify(left).localeCompare(JSON.stringify(right)),
        ),
      }),
});

export const createReadinessAnalysisFingerprint = (
  analysis: AnalyzeResponse,
): string =>
  fingerprint({
    originalRequest: analysis.originalRequest,
    requirements: [...analysis.requirements]
      .sort((left, right) => left.id.localeCompare(right.id))
      .map(requirementFingerprintValue),
    deliverables: [...analysis.deliverables]
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((deliverable) => ({
        ...deliverable,
        requirementIds: [...deliverable.requirementIds].sort(),
      })),
    constraints: {
      scope: analysis.brief.scope,
      exclusions: analysis.brief.exclusions,
      functionality: analysis.brief.functionality,
      design: analysis.brief.design,
      content: analysis.brief.content,
      responsibilities: analysis.brief.responsibilities,
      constraints: analysis.brief.constraints,
      timeline: analysis.brief.timeline,
      budget: analysis.brief.budget,
      successCriteria: analysis.brief.successCriteria,
    },
    agreedScope:
      analysis.scopeOverlay?.priorities
        .map((assignment) => ({ ...assignment }))
        .sort((left, right) =>
          left.requirementId.localeCompare(right.requirementId),
        ) ?? null,
  });

const classifyUnresolvedDecisions = (
  analysis: AnalyzeResponse,
): ReadinessDecision[] =>
  analysis.requirements.flatMap((requirement) => {
    if (requirement.status === 'confirmed') {
      return [];
    }

    const relatedQuestions = analysis.clarificationQuestions.filter(
      ({ requirementIds }) => requirementIds.includes(requirement.id),
    );
    const classification =
      relatedQuestions.length === 0 ||
      relatedQuestions.some(({ priority }) => priority === 'high')
        ? 'blocking'
        : 'non_blocking';

    return [{ requirementId: requirement.id, classification }];
  });

export const buildReadinessAssessment = (
  analysis: AnalyzeResponse,
  acceptanceCriteria: ReadinessAssessment['acceptanceCriteria'],
  acceptanceCriteriaApproved: boolean,
): ReadinessAssessment => {
  const unresolvedDecisions = classifyUnresolvedDecisions(analysis);
  const hasBlockers = unresolvedDecisions.some(
    ({ classification }) => classification === 'blocking',
  );

  return readinessAssessmentSchema.parse({
    analysisFingerprint: createReadinessAnalysisFingerprint(analysis),
    status: hasBlockers
      ? 'blocked'
      : acceptanceCriteriaApproved
        ? 'ready_to_start'
        : 'needs_acceptance_review',
    unresolvedDecisions,
    acceptanceCriteria,
    acceptanceCriteriaApproved,
  });
};

export const removeApprovedReadiness = (
  analysis: AnalyzeResponse,
): AnalyzeResponse => {
  const withoutOverlay = { ...analysis };
  delete withoutOverlay.readinessOverlay;
  return analyzeResponseSchema.parse(withoutOverlay);
};

export const reconcileApprovedReadinessOverlay = (
  previousAnalysis: AnalyzeResponse,
  updatedAnalysis: AnalyzeResponse,
): AnalyzeResponse => {
  const overlay = previousAnalysis.readinessOverlay;
  const withoutOverlay = removeApprovedReadiness(updatedAnalysis);

  if (
    overlay === undefined ||
    overlay.analysisFingerprint !==
      createReadinessAnalysisFingerprint(withoutOverlay)
  ) {
    return withoutOverlay;
  }

  return analyzeResponseSchema.parse({
    ...withoutOverlay,
    readinessOverlay: overlay,
  });
};

export const approveReadinessAssessment = (
  input: ReadinessApprovalRequest,
): ReadinessApprovalResponse => {
  const request = readinessApprovalRequestSchema.parse(input);
  const currentFingerprint = createReadinessAnalysisFingerprint(
    request.analysis,
  );

  if (request.assessment.analysisFingerprint !== currentFingerprint) {
    throw new StaleReadinessAssessmentError();
  }

  const readinessOverlay = approvedReadinessOverlaySchema.parse({
    analysisFingerprint: currentFingerprint,
    criteria: request.criteria,
  });
  const analysis = analyzeResponseSchema.parse({
    ...request.analysis,
    readinessOverlay,
  });
  const assessment = buildReadinessAssessment(
    analysis,
    readinessOverlay.criteria,
    true,
  );

  return readinessApprovalResponseSchema.parse({ analysis, assessment });
};
