import { z } from 'zod';

import type { AnalyzeResponse } from '../../contracts/http/analyze.js';
import {
  identifierSchema,
  nonWhitespaceStringSchema,
  type ContentLanguage,
} from '../../contracts/http/common.js';
import {
  inScopeDeliverablesFor,
  readinessForAnalysisSchema,
  readinessRequestSchema,
  type ReadinessAssessment,
  type ReadinessRequest,
} from '../../contracts/http/readiness.js';
import {
  StructuredCompletionError,
  requestStructuredJsonCompletion,
} from '../../integrations/structured-completion.js';
import { hasRelevantSemanticOverlap } from './evidence-validation.service.js';
import { introducesUnsupportedNumericClaims } from './numeric-claim-validation.js';
import {
  recordReadinessDiagnostic,
  type ReadinessDiagnosticStage,
} from './readiness.diagnostics.js';
import { buildReadinessSystemPrompt } from './readiness.prompt.js';
import {
  buildReadinessAssessment,
  createReadinessAnalysisFingerprint,
} from './readiness.service.js';

const rawAcceptanceCriterionSchema = z
  .object({
    statement: nonWhitespaceStringSchema.max(600),
    requirementIds: z.array(identifierSchema).min(1),
  })
  .strict()
  .superRefine(({ requirementIds }, context) => {
    const uniqueIds = new Set<string>();
    requirementIds.forEach((requirementId, index) => {
      if (uniqueIds.has(requirementId)) {
        context.addIssue({
          code: 'custom',
          message: 'Criterion requirement IDs must be unique',
          path: ['requirementIds', index],
        });
      }
      uniqueIds.add(requirementId);
    });
  });

const rawDeliverableCriteriaSchema = z
  .object({
    deliverableId: nonWhitespaceStringSchema,
    criteria: z.array(rawAcceptanceCriterionSchema).min(1).max(6),
  })
  .strict()
  .superRefine(({ criteria }, context) => {
    const normalizedCriteria = new Set<string>();
    criteria.forEach((criterion, index) => {
      const normalized = criterion.statement.trim().toLocaleLowerCase('en-IN');
      if (normalizedCriteria.has(normalized)) {
        context.addIssue({
          code: 'custom',
          message: 'Acceptance criteria must be unique within a deliverable',
          path: ['criteria', index],
        });
      }
      normalizedCriteria.add(normalized);
    });
  });

export const rawReadinessResponseSchema = z
  .object({
    deliverables: z.array(rawDeliverableCriteriaSchema).max(100),
  })
  .strict()
  .superRefine(({ deliverables }, context) => {
    const deliverableIds = new Set<string>();
    let criterionCount = 0;
    deliverables.forEach(({ deliverableId, criteria }, index) => {
      if (deliverableIds.has(deliverableId)) {
        context.addIssue({
          code: 'custom',
          message: 'Deliverable IDs must be unique',
          path: ['deliverables', index, 'deliverableId'],
        });
      }
      deliverableIds.add(deliverableId);
      criterionCount += criteria.length;
    });

    if (criterionCount > 100) {
      context.addIssue({
        code: 'custom',
        message: 'The response must contain at most 100 acceptance criteria',
        path: ['deliverables'],
      });
    }
  });

const generatedJsonSchema = z.toJSONSchema(rawReadinessResponseSchema, {
  target: 'draft-7',
});
delete generatedJsonSchema.$schema;

export const readinessGenerationJsonSchema = generatedJsonSchema;

const invalidResponse = (): StructuredCompletionError =>
  new StructuredCompletionError(
    'MALFORMED_RESPONSE',
    'The AI service returned an invalid readiness response',
  );

const issuePaths = (
  issues: readonly { code: string; path: PropertyKey[] }[],
): string[] =>
  issues.map(
    ({ code, path }) => `${path.map(String).join('.') || '<root>'}:${code}`,
  );

const rejectReadinessResponse = (
  stage: ReadinessDiagnosticStage,
  reason: string,
  details: Readonly<
    Record<string, boolean | number | string | readonly string[]>
  > = {},
): never => {
  recordReadinessDiagnostic(stage, 'failed', { reason, ...details });
  throw invalidResponse();
};

const confirmedRequirementValues = (
  analysis: AnalyzeResponse,
  requirementIds: readonly string[],
): string[] =>
  analysis.requirements.flatMap((requirement) =>
    requirement.status === 'confirmed' &&
    requirementIds.includes(requirement.id)
      ? [requirement.value]
      : [],
  );

const buildReadinessContext = (analysis: AnalyzeResponse): string =>
  JSON.stringify({
    deliverables: inScopeDeliverablesFor(analysis).map((deliverable) => ({
      id: deliverable.id,
      name: deliverable.name,
      description: deliverable.description,
      confirmedRequirements: analysis.requirements.flatMap((requirement) =>
        requirement.status === 'confirmed' &&
        deliverable.requirementIds.includes(requirement.id)
          ? [{ id: requirement.id, value: requirement.value }]
          : [],
      ),
    })),
    confirmedConstraints: {
      exclusions:
        analysis.brief.exclusions.status === 'confirmed'
          ? analysis.brief.exclusions.value
          : null,
      constraints:
        analysis.brief.constraints.status === 'confirmed'
          ? analysis.brief.constraints.value
          : null,
      timeline:
        analysis.brief.timeline.status === 'confirmed'
          ? analysis.brief.timeline.value
          : null,
      budget:
        analysis.brief.budget.status === 'confirmed'
          ? analysis.brief.budget.value
          : null,
    },
  });

const knownProjectText = (analysis: AnalyzeResponse): string =>
  [
    ...analysis.requirements.flatMap((requirement) =>
      requirement.status === 'missing' ? [] : [requirement.value],
    ),
    ...analysis.deliverables.flatMap(({ name, description }) => [
      name,
      description,
    ]),
    analysis.brief.exclusions.value,
    analysis.brief.constraints.value,
    analysis.brief.timeline.value,
    analysis.brief.budget.value,
  ].join('\n');

type RawAcceptanceCriterion = z.infer<typeof rawAcceptanceCriterionSchema>;

type CriteriaReferenceResult = {
  readonly criteriaByDeliverableId: ReadonlyMap<
    string,
    readonly RawAcceptanceCriterion[]
  >;
  readonly invalidRequirementReferenceCount: number;
  readonly unsupportedDecisionOverlapCount: number;
};

const filterCriteriaByReferences = (
  analysis: AnalyzeResponse,
  response: z.infer<typeof rawReadinessResponseSchema>,
): CriteriaReferenceResult => {
  const inScopeDeliverables = inScopeDeliverablesFor(analysis);
  const deliverablesById = new Map(
    inScopeDeliverables.map((deliverable) => [deliverable.id, deliverable]),
  );
  const inScopeDeliverableIds = new Set(
    inScopeDeliverables.map(({ id }) => id),
  );
  const deferredRequirementIds = new Set(
    analysis.deliverables.flatMap(({ id, requirementIds }) =>
      inScopeDeliverableIds.has(id) ? [] : requirementIds,
    ),
  );
  const unsupportedDecisionTexts = analysis.requirements.flatMap(
    (requirement) =>
      requirement.status !== 'confirmed' ||
      deferredRequirementIds.has(requirement.id)
        ? [`${requirement.label}\n${requirement.value}`]
        : [],
  );
  if (analysis.brief.exclusions.status !== 'missing') {
    unsupportedDecisionTexts.push(analysis.brief.exclusions.value);
  }

  const criteriaByDeliverableId = new Map<string, RawAcceptanceCriterion[]>();
  let invalidRequirementReferenceCount = 0;
  let unsupportedDecisionOverlapCount = 0;

  response.deliverables.forEach(({ deliverableId, criteria }) => {
    const deliverable = deliverablesById.get(deliverableId);
    if (deliverable === undefined) {
      return;
    }
    const confirmedRequirementIds = new Set(deliverable.requirementIds);
    const retainedCriteria: RawAcceptanceCriterion[] = [];

    criteria.forEach((criterion) => {
      if (
        criterion.requirementIds.some(
          (requirementId) => !confirmedRequirementIds.has(requirementId),
        )
      ) {
        invalidRequirementReferenceCount += 1;
        return;
      }
      if (
        unsupportedDecisionTexts.some((unsupported) =>
          hasRelevantSemanticOverlap(criterion.statement, unsupported),
        )
      ) {
        unsupportedDecisionOverlapCount += 1;
        return;
      }
      retainedCriteria.push(criterion);
    });
    criteriaByDeliverableId.set(deliverableId, retainedCriteria);
  });

  return {
    criteriaByDeliverableId,
    invalidRequirementReferenceCount,
    unsupportedDecisionOverlapCount,
  };
};

type NumericValidationResult = {
  readonly criteriaByDeliverableId: ReadonlyMap<
    string,
    readonly RawAcceptanceCriterion[]
  >;
  readonly unsupportedNumericCriterionCount: number;
};

const filterUnsupportedNumericCriteria = (
  analysis: AnalyzeResponse,
  criteriaByDeliverableId: ReadonlyMap<
    string,
    readonly RawAcceptanceCriterion[]
  >,
): NumericValidationResult => {
  const projectText = knownProjectText(analysis);
  const retainedByDeliverableId = new Map<string, RawAcceptanceCriterion[]>();
  let unsupportedNumericCriterionCount = 0;

  criteriaByDeliverableId.forEach((criteria, deliverableId) => {
    const retained = criteria.filter((criterion) => {
      if (
        introducesUnsupportedNumericClaims(projectText, criterion.statement)
      ) {
        unsupportedNumericCriterionCount += 1;
        return false;
      }
      return true;
    });
    retainedByDeliverableId.set(deliverableId, retained);
  });

  return {
    criteriaByDeliverableId: retainedByDeliverableId,
    unsupportedNumericCriterionCount,
  };
};

type DeliverableCoverageResult = {
  readonly expectedDeliverableCount: number;
  readonly responseDeliverableCount: number;
  readonly missingDeliverableCount: number;
  readonly unexpectedDeliverableCount: number;
};

const assessDeliverableCoverage = (
  analysis: AnalyzeResponse,
  response: z.infer<typeof rawReadinessResponseSchema>,
): DeliverableCoverageResult => {
  const expectedIds = new Set(
    inScopeDeliverablesFor(analysis).map(({ id }) => id),
  );
  const responseIds = new Set(
    response.deliverables.map(({ deliverableId }) => deliverableId),
  );

  return {
    expectedDeliverableCount: expectedIds.size,
    responseDeliverableCount: responseIds.size,
    missingDeliverableCount: [...expectedIds].filter(
      (id) => !responseIds.has(id),
    ).length,
    unexpectedDeliverableCount: [...responseIds].filter(
      (id) => !expectedIds.has(id),
    ).length,
  };
};

const buildAssessmentWithDiagnostics = (
  analysis: AnalyzeResponse,
  acceptanceCriteria: ReadinessAssessment['acceptanceCriteria'],
  acceptanceCriteriaApproved: boolean,
): ReadinessAssessment => {
  try {
    const assessment = buildReadinessAssessment(
      analysis,
      acceptanceCriteria,
      acceptanceCriteriaApproved,
    );
    recordReadinessDiagnostic('readiness_assessment_validation', 'passed', {
      status: assessment.status,
      unresolvedDecisionCount: assessment.unresolvedDecisions.length,
      acceptanceCriterionCount: assessment.acceptanceCriteria.length,
    });
    return assessment;
  } catch (error) {
    recordReadinessDiagnostic('readiness_assessment_validation', 'failed', {
      reason: 'assessment_construction_failed',
      errorType: error instanceof Error ? error.name : 'unknown_error',
      ...(error instanceof z.ZodError
        ? { issuePaths: issuePaths(error.issues) }
        : {}),
    });
    throw error;
  }
};

const manualReviewPrefix = {
  english: 'Manual review required — confirmed requirement:',
  hinglish: 'Manual review zaroori hai — confirmed requirement:',
} satisfies Record<ContentLanguage, string>;

const manualReviewCriterion = (
  analysis: AnalyzeResponse,
  deliverable: AnalyzeResponse['deliverables'][number],
): string => {
  const prefix = manualReviewPrefix[analysis.language];
  const source =
    confirmedRequirementValues(analysis, deliverable.requirementIds)[0] ??
    deliverable.description;
  const maximumSourceLength = 600 - prefix.length - 1;
  const boundedSource =
    source.length <= maximumSourceLength
      ? source
      : `${source.slice(0, Math.max(0, maximumSourceLength - 1)).trimEnd()}…`;

  return `${prefix} ${boundedSource}`;
};

const criteriaFromValidatedCandidates = (
  analysis: AnalyzeResponse,
  criteriaByDeliverableId: ReadonlyMap<
    string,
    readonly RawAcceptanceCriterion[]
  >,
): ReadinessAssessment['acceptanceCriteria'] =>
  inScopeDeliverablesFor(analysis).flatMap((deliverable, deliverableIndex) => {
    const generated = criteriaByDeliverableId.get(deliverable.id) ?? [];
    const statements =
      generated.length > 0
        ? generated.map(({ statement }) => statement)
        : [manualReviewCriterion(analysis, deliverable)];

    return statements.map((statement, criterionIndex) => ({
      id: `acceptance-${deliverableIndex + 1}-${criterionIndex + 1}`,
      deliverableId: deliverable.id,
      statement,
    }));
  });

export const generateReadinessAssessment = async (
  input: ReadinessRequest,
): Promise<ReadinessAssessment> => {
  const { analysis } = readinessRequestSchema.parse(input);
  const currentFingerprint = createReadinessAnalysisFingerprint(analysis);

  if (analysis.readinessOverlay?.analysisFingerprint === currentFingerprint) {
    const assessment = buildAssessmentWithDiagnostics(
      analysis,
      analysis.readinessOverlay.criteria,
      true,
    );
    const validated = readinessForAnalysisSchema.safeParse({
      analysis,
      assessment,
    });
    if (!validated.success) {
      recordReadinessDiagnostic('readiness_assessment_validation', 'failed', {
        reason: 'approved_assessment_reference_validation_failed',
        issuePaths: issuePaths(validated.error.issues),
      });
      return readinessForAnalysisSchema.parse({ analysis, assessment })
        .assessment;
    }
    return validated.data.assessment;
  }

  const inScopeDeliverables = inScopeDeliverablesFor(analysis);
  if (inScopeDeliverables.length === 0) {
    return buildAssessmentWithDiagnostics(analysis, [], false);
  }

  let response: unknown;
  try {
    response = await requestStructuredJsonCompletion({
      systemInstructions: buildReadinessSystemPrompt(analysis.language),
      userMessages: [buildReadinessContext(analysis)],
      responseSchema: {
        name: 'briefready_project_readiness',
        schema: readinessGenerationJsonSchema,
      },
    });
  } catch (error) {
    const code =
      error instanceof StructuredCompletionError
        ? error.code
        : 'unexpected_completion_error';
    const parsingFailure =
      code === 'EMPTY_RESPONSE' || code === 'MALFORMED_RESPONSE';
    recordReadinessDiagnostic(
      parsingFailure ? 'structured_response_parsing' : 'provider_completion',
      'failed',
      { reason: code },
    );
    throw error;
  }

  recordReadinessDiagnostic('provider_completion', 'passed');
  recordReadinessDiagnostic('structured_response_parsing', 'passed');
  const parsed = rawReadinessResponseSchema.safeParse(response);

  if (!parsed.success) {
    return rejectReadinessResponse(
      'response_schema_validation',
      'response_schema_invalid',
      { issuePaths: issuePaths(parsed.error.issues) },
    );
  }
  const criterionCount = parsed.data.deliverables.reduce(
    (count, deliverable) => count + deliverable.criteria.length,
    0,
  );
  recordReadinessDiagnostic('response_schema_validation', 'passed', {
    deliverableCount: parsed.data.deliverables.length,
    criterionCount,
  });

  const coverage = assessDeliverableCoverage(analysis, parsed.data);
  if (
    coverage.missingDeliverableCount > 0 ||
    coverage.unexpectedDeliverableCount > 0
  ) {
    return rejectReadinessResponse(
      'deliverable_coverage_validation',
      'deliverable_coverage_mismatch',
      coverage,
    );
  }
  recordReadinessDiagnostic('deliverable_coverage_validation', 'passed', {
    expectedDeliverableCount: coverage.expectedDeliverableCount,
    responseDeliverableCount: coverage.responseDeliverableCount,
  });

  const referenceValidation = filterCriteriaByReferences(analysis, parsed.data);
  const referenceFilteredCount =
    referenceValidation.invalidRequirementReferenceCount +
    referenceValidation.unsupportedDecisionOverlapCount;
  recordReadinessDiagnostic('requirement_reference_validation', 'passed', {
    candidateCriterionCount: criterionCount,
    retainedCriterionCount: criterionCount - referenceFilteredCount,
    invalidRequirementReferenceCount:
      referenceValidation.invalidRequirementReferenceCount,
    unsupportedDecisionOverlapCount:
      referenceValidation.unsupportedDecisionOverlapCount,
  });

  const numericValidation = filterUnsupportedNumericCriteria(
    analysis,
    referenceValidation.criteriaByDeliverableId,
  );
  recordReadinessDiagnostic('numeric_claim_validation', 'passed', {
    unsupportedNumericCriterionCount:
      numericValidation.unsupportedNumericCriterionCount,
  });

  return buildAssessmentWithDiagnostics(
    analysis,
    criteriaFromValidatedCandidates(
      analysis,
      numericValidation.criteriaByDeliverableId,
    ),
    false,
  );
};
