import {
  clarifyRequestSchema,
  clarifyResponseSchema,
  type ClarifyRequest,
  type ClarifyResponse,
  type ClientAnswerRecord,
} from '../../contracts/http/clarify.js';
import {
  TO_BE_CONFIRMED,
  type ContentLanguage,
} from '../../contracts/http/common.js';
import {
  requirementSchema,
  type Evidence,
  type Requirement,
} from '../../contracts/http/requirements.js';
import { buildStructuredBrief } from './brief-builder.service.js';
import {
  hasRelevantSemanticOverlap,
  requirementCategoryLabelsFor,
  validateRequirementEvidence,
  type EvidenceValidationResult,
} from './evidence-validation.service.js';
import { StructuredCompletionError } from '../../integrations/structured-completion.js';
import {
  extractRequirements,
  type AdaptiveExtractionContext,
} from './requirement-extraction.service.js';
import type {
  AdaptiveExtractedRequirement,
  RawExtractedRequirement,
} from './requirement-extraction-response.schema.js';
import { rawExtractedRequirementSchema } from './requirement-extraction-response.schema.js';
import { recordAdaptiveDiagnostic } from './adaptive-interview.diagnostics.js';
import { reconcileApprovedScopeOverlay } from './scope-negotiation.service.js';
import { reconcileApprovedReadinessOverlay } from './readiness.service.js';

export type ClarificationOptions = {
  adaptiveContext?: AdaptiveExtractionContext;
};

const evidenceIsValid = (
  evidence: Evidence,
  originalRequest: string,
  answersById: ReadonlyMap<string, string>,
): boolean => {
  if (evidence.source === 'client_answer') {
    return (
      answersById.get(evidence.clientAnswerId)?.includes(evidence.excerpt) ===
      true
    );
  }

  return (
    originalRequest.slice(evidence.startIndex, evidence.endIndex) ===
    evidence.excerpt
  );
};

const revalidatePreviousRequirement = (
  requirement: Requirement,
  originalRequest: string,
  answersById: ReadonlyMap<string, string>,
  language: ContentLanguage,
): Requirement => {
  if (requirement.status === 'missing') {
    return requirement;
  }

  const validEvidence = requirement.evidence.filter((evidence) =>
    evidenceIsValid(evidence, originalRequest, answersById),
  );

  if (validEvidence.length === 0) {
    return requirementSchema.parse({
      id: requirement.id,
      category: requirement.category,
      label: requirementCategoryLabelsFor(language)[requirement.category],
      status: 'missing',
      value: TO_BE_CONFIRMED,
    });
  }

  return requirementSchema.parse({
    ...requirement,
    status:
      requirement.status === 'confirmed' &&
      validEvidence.length === requirement.evidence.length
        ? 'confirmed'
        : 'unclear',
    evidence: validEvidence,
  });
};

const nextSequentialId = (usedIds: Set<string>, prefix: string): string => {
  let sequence = usedIds.size + 1;
  let id = `${prefix}-${sequence}`;

  while (usedIds.has(id)) {
    sequence += 1;
    id = `${prefix}-${sequence}`;
  }

  usedIds.add(id);
  return id;
};

const withId = (requirement: Requirement, id: string): Requirement =>
  requirementSchema.parse({ ...requirement, id });

const sameRequirement = (left: Requirement, right: Requirement): boolean =>
  left.category === right.category &&
  left.status === right.status &&
  left.value === right.value;

const sameEvidence = (left: Evidence, right: Evidence): boolean => {
  if (left.source !== right.source || left.excerpt !== right.excerpt) {
    return false;
  }

  return left.source === 'client_answer'
    ? right.source === 'client_answer' &&
        left.clientAnswerId === right.clientAnswerId
    : right.source === 'original_request' &&
        left.startIndex === right.startIndex &&
        left.endIndex === right.endIndex;
};

const mergeEvidence = (left: Requirement, right: Requirement): Requirement => {
  if (left.status === 'missing' || right.status === 'missing') {
    return left;
  }

  const evidence = [...left.evidence];
  for (const item of right.evidence) {
    if (!evidence.some((existing) => sameEvidence(existing, item))) {
      evidence.push(item);
    }
  }

  return requirementSchema.parse({ ...left, evidence });
};

const exclusionValuesFrom = (value: string): ReadonlySet<string> =>
  new Set(
    value
      .split('\n')
      .map((line) => line.replace(/^-\s+/, '').trim())
      .filter((line) => line.length > 0),
  );

const isExclusion = (
  requirement: Requirement,
  exclusionValues: ReadonlySet<string>,
): boolean =>
  requirement.status !== 'missing' && exclusionValues.has(requirement.value);

const hasClientAnswerEvidence = (requirement: Requirement): boolean =>
  requirement.status !== 'missing' &&
  requirement.evidence.some(({ source }) => source === 'client_answer');

const normalizedText = (value: string): string =>
  value
    .normalize('NFKC')
    .toLocaleLowerCase('en-IN')
    .replace(/\s+/gu, ' ')
    .trim();

const explicitlyReferencesPreviousRequirement = (
  candidate: Requirement,
  previous: Requirement,
): boolean => {
  if (candidate.status === 'missing' || previous.status === 'missing') {
    return false;
  }

  const previousEvidence = previous.evidence.map(({ excerpt }) =>
    normalizedText(excerpt),
  );

  return candidate.evidence.some(
    (evidence) =>
      evidence.source === 'client_answer' &&
      previousEvidence.some((excerpt) =>
        normalizedText(evidence.excerpt).includes(excerpt),
      ),
  );
};

const explicitlySignalsCorrection = (requirement: Requirement): boolean =>
  requirement.status !== 'missing' &&
  requirement.evidence.some(
    (evidence) =>
      evidence.source === 'client_answer' &&
      /\b(?:correction|instead of|replace)\b/iu.test(evidence.excerpt),
  );

const combineRequirements = (
  previous: readonly Requirement[],
  newlyValidated: EvidenceValidationResult,
  targetedRequirementIds: ReadonlySet<string>,
): EvidenceValidationResult => {
  const result = [...previous];
  const usedIds = new Set(result.map(({ id }) => id));
  const exclusionIds = new Set(newlyValidated.exclusionRequirementIds);
  const consumedNewIds = new Set<string>();
  const targetedCategories = new Set(
    previous.flatMap((requirement) =>
      targetedRequirementIds.has(requirement.id) ? [requirement.category] : [],
    ),
  );

  for (const targetId of targetedRequirementIds) {
    const targetIndex = result.findIndex(({ id }) => id === targetId);
    const target = result[targetIndex];

    if (
      targetIndex === -1 ||
      target === undefined ||
      target.status === 'confirmed'
    ) {
      continue;
    }

    const candidate = newlyValidated.requirements.find(
      (requirement) =>
        !consumedNewIds.has(requirement.id) &&
        requirement.category === target.category &&
        hasClientAnswerEvidence(requirement),
    );

    if (candidate === undefined) {
      continue;
    }

    result[targetIndex] = withId(candidate, target.id);
    consumedNewIds.add(candidate.id);
  }

  for (const candidate of newlyValidated.requirements) {
    if (consumedNewIds.has(candidate.id) || candidate.status === 'missing') {
      continue;
    }

    if (!hasClientAnswerEvidence(candidate)) {
      continue;
    }

    const duplicateIndex = result.findIndex((requirement) =>
      sameRequirement(requirement, candidate),
    );
    if (duplicateIndex !== -1) {
      const duplicate = result[duplicateIndex];
      if (duplicate !== undefined) {
        result[duplicateIndex] = mergeEvidence(duplicate, candidate);
      }
      continue;
    }

    const conflictIndex = result.findIndex(
      (requirement) =>
        requirement.status === 'confirmed' &&
        requirement.category === candidate.category &&
        candidate.status === 'unclear' &&
        candidate.evidence.some(
          (candidateEvidence) =>
            candidateEvidence.source === 'original_request' &&
            requirement.evidence.some(
              (existingEvidence) =>
                existingEvidence.source === 'original_request' &&
                existingEvidence.excerpt === candidateEvidence.excerpt,
            ),
        ),
    );
    if (conflictIndex !== -1) {
      const conflict = result[conflictIndex];
      if (conflict !== undefined) {
        result[conflictIndex] = withId(candidate, conflict.id);
      }
      continue;
    }

    // Omission by the model is never a correction. A confirmed fact is replaced
    // only when the new answer explicitly refers to its original evidence.
    const correctedIndex = result.findIndex(
      (requirement) =>
        candidate.status === 'confirmed' &&
        requirement.status === 'confirmed' &&
        requirement.category === candidate.category &&
        !targetedCategories.has(candidate.category) &&
        (explicitlyReferencesPreviousRequirement(candidate, requirement) ||
          (explicitlySignalsCorrection(candidate) &&
            result.filter(
              (existing) =>
                existing.status === 'confirmed' &&
                existing.category === candidate.category,
            ).length === 1)) &&
        !newlyValidated.requirements.some(
          (extractedRequirement) =>
            extractedRequirement.status === 'confirmed' &&
            extractedRequirement.category === requirement.category &&
            extractedRequirement.value === requirement.value &&
            extractedRequirement.evidence.some(
              ({ source }) => source === 'original_request',
            ),
        ),
    );
    if (correctedIndex !== -1) {
      const corrected = result[correctedIndex];
      if (corrected !== undefined) {
        result[correctedIndex] = withId(candidate, corrected.id);
      }
      continue;
    }

    result.push(withId(candidate, nextSequentialId(usedIds, 'requirement')));
  }

  const finalExclusionIds = result.flatMap((requirement) => {
    const sourceCandidate = newlyValidated.requirements.find(
      (candidate) =>
        candidate.category === requirement.category &&
        candidate.value === requirement.value,
    );
    return sourceCandidate !== undefined && exclusionIds.has(sourceCandidate.id)
      ? [requirement.id]
      : [];
  });

  return {
    originalRequest: newlyValidated.originalRequest,
    requirements: result,
    exclusionRequirementIds: finalExclusionIds,
  };
};

const toRawRequirement = (
  requirement: AdaptiveExtractedRequirement,
): RawExtractedRequirement =>
  rawExtractedRequirementSchema.parse({
    category: requirement.category,
    kind: requirement.kind,
    basis: requirement.basis,
    statement: requirement.statement,
    status: requirement.status,
    sourceQuotations: requirement.evidenceReferences.map(
      ({ quotation }) => quotation,
    ),
    suggestedClarificationQuestion: requirement.suggestedClarificationQuestion,
  });

const evidenceUsesSameSource = (
  candidate: Requirement,
  existing: Requirement,
): boolean =>
  candidate.status !== 'missing' &&
  existing.status !== 'missing' &&
  candidate.evidence.some((candidateEvidence) =>
    existing.evidence.some((existingEvidence) => {
      const excerptsOverlap =
        candidateEvidence.excerpt.includes(existingEvidence.excerpt) ||
        existingEvidence.excerpt.includes(candidateEvidence.excerpt);
      if (
        !excerptsOverlap ||
        candidateEvidence.source !== existingEvidence.source
      ) {
        return false;
      }

      return candidateEvidence.source === 'original_request'
        ? true
        : existingEvidence.source === 'client_answer' &&
            candidateEvidence.clientAnswerId ===
              existingEvidence.clientAnswerId;
    }),
  );

type AdaptiveCombination = EvidenceValidationResult & {
  resultIdByExtractedId: ReadonlyMap<string, string>;
  appliedTargetIds: ReadonlySet<string>;
  rejectedOperationReasons: readonly string[];
};

const answerRelatesToRequirement = (
  answer: string,
  requirement: Requirement,
): boolean =>
  requirement.status !== 'missing' &&
  [
    requirement.value,
    ...requirement.evidence.map(({ excerpt }) => excerpt),
  ].some((reference) => hasRelevantSemanticOverlap(answer, reference));

const combineAdaptiveRequirements = (
  previous: readonly Requirement[],
  newlyValidated: EvidenceValidationResult,
  extracted: readonly AdaptiveExtractedRequirement[],
  currentAnswers: readonly ClientAnswerRecord[],
  previousQuestionByRequirementId: ReadonlyMap<string, string>,
  activeRequirementId: string,
): AdaptiveCombination => {
  const result = [...previous];
  const usedIds = new Set(result.map(({ id }) => id));
  const currentAnswerById = new Map(
    currentAnswers.map(({ id, answer }) => [id, answer]),
  );
  const exclusionIds = new Set(newlyValidated.exclusionRequirementIds);
  const resultIdByExtractedId = new Map<string, string>();
  const appliedTargetIds = new Set<string>();
  const rejectedOperationReasons: string[] = [];
  const finalExclusionIds = new Set<string>();
  const missingDecisionIdsByKey = new Map<string, string>(
    result.flatMap((requirement) => {
      const question = previousQuestionByRequirementId.get(requirement.id);
      return requirement.status === 'missing' && question !== undefined
        ? [
            [
              `${requirement.category}:${normalizedText(question)}`,
              requirement.id,
            ] as const,
          ]
        : [];
    }),
  );

  extracted.forEach((instruction, index) => {
    const rejectOperation = (reason: string): void => {
      rejectedOperationReasons.push(
        `${index}:${instruction.operation}:${reason}`,
      );
    };
    const candidate = newlyValidated.requirements[index];
    if (candidate === undefined) {
      rejectOperation('validated_candidate_missing');
      return;
    }

    if (instruction.operation === 'discover') {
      if (
        instruction.status !== 'missing' &&
        (candidate.status === 'missing' || !hasClientAnswerEvidence(candidate))
      ) {
        rejectOperation('discovery_lacks_valid_answer_evidence');
        return;
      }
      const suggestion = newlyValidated.clarificationSuggestions?.get(
        candidate.id,
      );
      const missingDecisionKey =
        candidate.status === 'missing' && suggestion !== undefined
          ? `${candidate.category}:${normalizedText(suggestion.question)}`
          : undefined;
      const duplicateMissingId =
        missingDecisionKey === undefined
          ? undefined
          : missingDecisionIdsByKey.get(missingDecisionKey);
      const duplicate =
        duplicateMissingId !== undefined
          ? result.find(({ id }) => id === duplicateMissingId)
          : candidate.status === 'missing'
            ? undefined
            : result.find((existing) => sameRequirement(existing, candidate));

      if (duplicate !== undefined) {
        resultIdByExtractedId.set(candidate.id, duplicate.id);
        return;
      }

      const id = nextSequentialId(usedIds, 'requirement');
      result.push(withId(candidate, id));
      resultIdByExtractedId.set(candidate.id, id);
      if (missingDecisionKey !== undefined) {
        missingDecisionIdsByKey.set(missingDecisionKey, id);
      }
      if (exclusionIds.has(candidate.id)) {
        finalExclusionIds.add(id);
      }
      return;
    }

    const targetId = instruction.targetRequirementId;
    const targetIndex = result.findIndex(({ id }) => id === targetId);
    const target = result[targetIndex];
    if (target === undefined) {
      rejectOperation('target_requirement_missing');
      return;
    }
    if (!hasClientAnswerEvidence(candidate)) {
      rejectOperation('candidate_lacks_valid_answer_evidence');
      return;
    }

    const currentAnswerTexts =
      candidate.status === 'missing'
        ? []
        : candidate.evidence.flatMap((evidence) =>
            evidence.source === 'client_answer'
              ? [currentAnswerById.get(evidence.clientAnswerId)]
              : [],
          );
    if (!currentAnswerTexts.some((answer) => answer !== undefined)) {
      rejectOperation('current_answer_evidence_unavailable');
      return;
    }
    const isActiveUnresolvedTarget =
      target.id === activeRequirementId && target.status !== 'confirmed';
    const answerReferencesTarget = currentAnswerTexts.some(
      (answer) =>
        answer !== undefined && answerRelatesToRequirement(answer, target),
    );
    const categoriesMatch = candidate.category === target.category;
    const isSupportedConflict =
      instruction.operation === 'conflict' &&
      categoriesMatch &&
      candidate.status === 'unclear' &&
      ((isActiveUnresolvedTarget && target.status === 'unclear') ||
        (answerReferencesTarget && evidenceUsesSameSource(candidate, target)));
    const canReplace =
      (instruction.operation === 'resolve' &&
        categoriesMatch &&
        target.status !== 'confirmed') ||
      (instruction.operation === 'correct' &&
        categoriesMatch &&
        (isActiveUnresolvedTarget || answerReferencesTarget)) ||
      isSupportedConflict;
    if (!canReplace) {
      const reason = !categoriesMatch
        ? 'target_category_mismatch'
        : !answerReferencesTarget
          ? 'answer_not_related_to_target'
          : instruction.operation === 'conflict' &&
              candidate.status !== 'unclear'
            ? 'conflict_candidate_not_unclear'
            : instruction.operation === 'conflict' &&
                !evidenceUsesSameSource(candidate, target)
              ? 'conflict_evidence_source_mismatch'
              : 'operation_not_authorized';
      rejectOperation(reason);
      return;
    }

    result[targetIndex] = withId(candidate, target.id);
    resultIdByExtractedId.set(candidate.id, target.id);
    appliedTargetIds.add(target.id);
    if (exclusionIds.has(candidate.id)) {
      finalExclusionIds.add(target.id);
    }
  });

  return {
    originalRequest: newlyValidated.originalRequest,
    requirements: result,
    exclusionRequirementIds: [...finalExclusionIds],
    resultIdByExtractedId,
    appliedTargetIds,
    rejectedOperationReasons,
  };
};

const assertEffectiveAdaptiveResult = (
  activeRequirementId: string,
  activeQuestion: string,
  previousRequirements: readonly Requirement[],
  combined: AdaptiveCombination,
  newlyValidated: EvidenceValidationResult,
): void => {
  const previous = previousRequirements.find(
    ({ id }) => id === activeRequirementId,
  );
  const updated = combined.requirements.find(
    ({ id }) => id === activeRequirementId,
  );
  const extractedRequirement = newlyValidated.requirements.find(
    ({ id }) => combined.resultIdByExtractedId.get(id) === activeRequirementId,
  );
  const followUp =
    extractedRequirement === undefined
      ? undefined
      : newlyValidated.clarificationSuggestions?.get(extractedRequirement.id);
  const decisionChanged =
    previous !== undefined &&
    updated !== undefined &&
    (previous.status !== updated.status || previous.value !== updated.value);
  const hasDistinctFollowUp =
    followUp !== undefined &&
    normalizedText(followUp.question) !== normalizedText(activeQuestion);

  if (
    !combined.appliedTargetIds.has(activeRequirementId) ||
    (!decisionChanged && !hasDistinctFollowUp)
  ) {
    recordAdaptiveDiagnostic('ineffective_response_validation', 'failed', {
      reason: !combined.appliedTargetIds.has(activeRequirementId)
        ? 'active_requirement_operation_not_applied'
        : 'no_decision_change_or_distinct_follow_up',
      decisionChanged,
      hasDistinctFollowUp,
      rejectedOperationReasons: combined.rejectedOperationReasons,
    });
    throw new StructuredCompletionError(
      'INEFFECTIVE_RESPONSE',
      'The AI service returned an ineffective adaptive clarification response',
    );
  }

  recordAdaptiveDiagnostic('ineffective_response_validation', 'passed', {
    decisionChanged,
    hasDistinctFollowUp,
  });
};

export const clarifyBrief = async (
  input: ClarifyRequest,
  options: ClarificationOptions = {},
): Promise<ClarifyResponse> => {
  const request = clarifyRequestSchema.parse(input);
  const answered = request.answers.filter(
    (answer) => answer.status === 'answered',
  );
  const usedAnswerIds = new Set(request.previousAnswers.map(({ id }) => id));
  const newAnswerRecords: ClientAnswerRecord[] = answered.map((answer) => ({
    id: nextSequentialId(usedAnswerIds, 'client-answer'),
    ...answer,
  }));
  const answerHistory = [...request.previousAnswers, ...newAnswerRecords];

  if (newAnswerRecords.length === 0) {
    return clarifyResponseSchema.parse({
      analysis: request.previousAnalysis,
      answerHistory,
    });
  }

  const answersById = new Map(
    answerHistory.map(({ id, answer }) => [id, answer]),
  );
  const previousRequirements = request.previousAnalysis.requirements.map(
    (requirement) =>
      revalidatePreviousRequirement(
        requirement,
        request.originalRequest,
        answersById,
        request.language,
      ),
  );
  const adaptiveContext = options.adaptiveContext;
  const extractionAnswers = newAnswerRecords.map(
    ({ id, question, answer }) => ({ id, question, answer }),
  );
  let adaptiveExtracted: AdaptiveExtractedRequirement[] | undefined;
  let rawExtracted: RawExtractedRequirement[];
  if (adaptiveContext === undefined) {
    rawExtracted = await extractRequirements(
      request.originalRequest,
      extractionAnswers.map(({ question, answer }) => ({ question, answer })),
      request.language,
    );
  } else {
    adaptiveExtracted = await extractRequirements(
      request.originalRequest,
      extractionAnswers,
      request.language,
      { adaptiveContext },
    );
    rawExtracted = adaptiveExtracted.map(toRawRequirement);
  }
  let newlyValidated: EvidenceValidationResult;
  try {
    newlyValidated = validateRequirementEvidence(
      request.originalRequest,
      rawExtracted,
      answerHistory,
      request.language,
      adaptiveExtracted === undefined
        ? {
            preferredClientAnswerIds: new Set(
              newAnswerRecords.map(({ id }) => id),
            ),
          }
        : {
            evidenceReferences: adaptiveExtracted.map(
              ({ evidenceReferences }) => evidenceReferences,
            ),
          },
    );
  } catch (error) {
    if (adaptiveExtracted !== undefined) {
      recordAdaptiveDiagnostic('evidence_validation', 'failed', {
        reason: 'validation_exception',
        errorType: error instanceof Error ? error.name : 'unknown_error',
      });
    }
    throw error;
  }
  if (adaptiveExtracted !== undefined) {
    const statusChangedCount = adaptiveExtracted.filter(
      ({ status }, index) =>
        newlyValidated.requirements[index]?.status !== status,
    ).length;
    recordAdaptiveDiagnostic(
      'evidence_validation',
      statusChangedCount === 0 ? 'passed' : 'failed',
      {
        ...(statusChangedCount === 0
          ? {}
          : { reason: 'one_or_more_extracted_statuses_not_grounded' }),
        requirementCount: newlyValidated.requirements.length,
        confirmedCount: newlyValidated.requirements.filter(
          ({ status }) => status === 'confirmed',
        ).length,
        unclearCount: newlyValidated.requirements.filter(
          ({ status }) => status === 'unclear',
        ).length,
        missingCount: newlyValidated.requirements.filter(
          ({ status }) => status === 'missing',
        ).length,
        statusChangedCount,
      },
    );
  }
  const answeredQuestionIds = new Set(
    answered.map(({ questionId }) => questionId),
  );
  const targetedRequirementIds = new Set(
    request.previousAnalysis.clarificationQuestions.flatMap((question) =>
      answeredQuestionIds.has(question.id) ? question.requirementIds : [],
    ),
  );
  const previousQuestionByRequirementId = new Map(
    request.previousAnalysis.clarificationQuestions.flatMap((question) =>
      question.requirementIds.map(
        (requirementId) => [requirementId, question.question] as const,
      ),
    ),
  );
  let combined: EvidenceValidationResult;
  let adaptiveResultIdMap: ReadonlyMap<string, string> | undefined;
  if (adaptiveContext !== undefined && adaptiveExtracted !== undefined) {
    const adaptiveCombined = combineAdaptiveRequirements(
      previousRequirements,
      newlyValidated,
      adaptiveExtracted,
      newAnswerRecords,
      previousQuestionByRequirementId,
      adaptiveContext.activeRequirementId,
    );
    recordAdaptiveDiagnostic('adaptive_requirement_merge', 'passed', {
      operationCount: adaptiveExtracted.length,
      appliedTargetCount: adaptiveCombined.appliedTargetIds.size,
      mappedOperationCount: adaptiveCombined.resultIdByExtractedId.size,
      rejectedOperationReasons: adaptiveCombined.rejectedOperationReasons,
    });
    const activeQuestion = request.previousAnalysis.clarificationQuestions.find(
      ({ id }) => id === adaptiveContext.activeQuestionId,
    );
    if (activeQuestion === undefined) {
      recordAdaptiveDiagnostic('adaptive_requirement_merge', 'failed', {
        reason: 'active_question_missing_from_analysis',
      });
      throw new StructuredCompletionError(
        'MALFORMED_RESPONSE',
        'Adaptive clarification context does not match the active question',
      );
    }
    assertEffectiveAdaptiveResult(
      adaptiveContext.activeRequirementId,
      activeQuestion.question,
      previousRequirements,
      adaptiveCombined,
      newlyValidated,
    );
    combined = adaptiveCombined;
    adaptiveResultIdMap = adaptiveCombined.resultIdByExtractedId;
  } else {
    combined = combineRequirements(
      previousRequirements,
      newlyValidated,
      targetedRequirementIds,
    );
  }

  const clarificationSuggestions = new Map(
    request.previousAnalysis.clarificationQuestions.flatMap((question) =>
      question.requirementIds.map(
        (requirementId) =>
          [
            requirementId,
            {
              question: question.question,
              whyItMatters: question.whyItMatters,
              suggestedAnswers: question.suggestedAnswers,
              priority: question.priority,
            },
          ] as const,
      ),
    ),
  );

  for (const requirement of combined.requirements) {
    if (requirement.status === 'confirmed') {
      clarificationSuggestions.delete(requirement.id);
      continue;
    }

    const matchingNewRequirement =
      adaptiveResultIdMap === undefined
        ? newlyValidated.requirements.find(
            (candidate) =>
              candidate.category === requirement.category &&
              candidate.value === requirement.value,
          )
        : newlyValidated.requirements.find(
            (candidate) =>
              adaptiveResultIdMap.get(candidate.id) === requirement.id,
          );
    const newSuggestion =
      matchingNewRequirement === undefined
        ? undefined
        : newlyValidated.clarificationSuggestions?.get(
            matchingNewRequirement.id,
          );

    if (newSuggestion !== undefined) {
      clarificationSuggestions.set(requirement.id, newSuggestion);
    }
  }
  combined.clarificationSuggestions = clarificationSuggestions;
  const previousExclusionValues = exclusionValuesFrom(
    request.previousAnalysis.brief.exclusions.value,
  );

  for (const requirement of combined.requirements) {
    if (
      isExclusion(requirement, previousExclusionValues) &&
      !combined.exclusionRequirementIds.includes(requirement.id)
    ) {
      combined.exclusionRequirementIds.push(requirement.id);
    }
  }

  const rebuiltAnalysis = buildStructuredBrief(combined, request.language);
  const scopeReconciledAnalysis = reconcileApprovedScopeOverlay(
    request.previousAnalysis,
    rebuiltAnalysis,
  );
  const analysis = reconcileApprovedReadinessOverlay(
    request.previousAnalysis,
    scopeReconciledAnalysis,
  );

  return clarifyResponseSchema.parse({ analysis, answerHistory });
};
