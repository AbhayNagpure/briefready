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

const nextRequirementId = (usedIds: Set<string>): string => {
  let sequence = usedIds.size + 1;
  let id = `requirement-${sequence}`;

  while (usedIds.has(id)) {
    sequence += 1;
    id = `requirement-${sequence}`;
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

const mergeEvidence = (left: Requirement, right: Requirement): Requirement => {
  if (left.status === 'missing' || right.status === 'missing') {
    return left;
  }

  const evidence = [...left.evidence];
  for (const item of right.evidence) {
    if (
      !evidence.some(
        (existing) => JSON.stringify(existing) === JSON.stringify(item),
      )
    ) {
      evidence.push(item);
    }
  }

  return requirementSchema.parse({ ...left, evidence });
};

const isExclusion = (
  requirement: Requirement,
  exclusionsValue: string,
): boolean =>
  requirement.status !== 'missing' &&
  exclusionsValue
    .split('\n')
    .map((line) => line.replace(/^-\s+/, '').trim())
    .includes(requirement.value);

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
        requirement.status !== 'missing' &&
        requirement.evidence.some(({ source }) => source === 'client_answer'),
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

    const clientBacked = candidate.evidence.some(
      ({ source }) => source === 'client_answer',
    );
    if (!clientBacked) {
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

    // Answers to a category's own "remaining details" question are additive.
    // An untargeted confirmed replacement is accepted only when extraction no
    // longer retains the original fact, which is how the prompt marks an
    // explicit correction rather than an unresolved conflict.
    const correctedIndex = result.findIndex(
      (requirement) =>
        candidate.status === 'confirmed' &&
        requirement.status === 'confirmed' &&
        requirement.category === candidate.category &&
        !targetedCategories.has(candidate.category) &&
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

    result.push(withId(candidate, nextRequirementId(usedIds)));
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
  const newAnswerRecords: ClientAnswerRecord[] = answered.map((answer) => {
    let sequence = usedAnswerIds.size + 1;
    let id = `client-answer-${sequence}`;
    while (usedAnswerIds.has(id)) {
      sequence += 1;
      id = `client-answer-${sequence}`;
    }
    usedAnswerIds.add(id);
    return { id, ...answer };
  });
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
  const previousExclusionsValue =
    request.previousAnalysis.brief.exclusions.value;

  for (const requirement of combined.requirements) {
    if (
      isExclusion(requirement, previousExclusionsValue) &&
      !combined.exclusionRequirementIds.includes(requirement.id)
    ) {
      combined.exclusionRequirementIds.push(requirement.id);
    }
  }

  const analysis = buildStructuredBrief(combined, request.language);

  return clarifyResponseSchema.parse({ analysis, answerHistory });
};
