import {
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
  requirementCategoryLabelsFor,
  validateRequirementEvidence,
  type EvidenceValidationResult,
} from './evidence-validation.service.js';
import { extractRequirements } from './requirement-extraction.service.js';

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

export const clarifyBrief = async (
  request: ClarifyRequest,
): Promise<ClarifyResponse> => {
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
  const extracted = await extractRequirements(
    request.originalRequest,
    newAnswerRecords.map(({ question, answer }) => ({ question, answer })),
    request.language,
  );
  const newlyValidated = validateRequirementEvidence(
    request.originalRequest,
    extracted,
    answerHistory,
    request.language,
  );
  const answeredQuestionIds = new Set(
    answered.map(({ questionId }) => questionId),
  );
  const targetedRequirementIds = new Set(
    request.previousAnalysis.clarificationQuestions.flatMap((question) =>
      answeredQuestionIds.has(question.id) ? question.requirementIds : [],
    ),
  );
  const combined = combineRequirements(
    previousRequirements,
    newlyValidated,
    targetedRequirementIds,
  );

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

    const matchingNewRequirement = newlyValidated.requirements.find(
      (candidate) =>
        candidate.category === requirement.category &&
        candidate.value === requirement.value,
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

  const analysis = buildStructuredBrief(combined, request.language);

  return clarifyResponseSchema.parse({ analysis, answerHistory });
};
