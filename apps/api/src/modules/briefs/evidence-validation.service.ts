import {
  TO_BE_CONFIRMED,
  type ContentLanguage,
} from '../../contracts/http/common.js';
import {
  requirementSchema,
  type Evidence,
  type Requirement,
  type RequirementCategory,
} from '../../contracts/http/requirements.js';
import type {
  RawExtractedRequirement,
  SuggestedClarificationQuestion,
} from './requirement-extraction-response.schema.js';

export const requirementCategoryLabels = {
  project_overview: 'Project overview',
  objectives: 'Project objectives',
  target_audience: 'Target audience',
  scope: 'Project scope',
  functionality: 'Required functionality',
  content: 'Content requirements',
  design: 'Design requirements',
  technical: 'Technical requirements',
  responsibilities: 'Project responsibilities',
  timeline: 'Project timeline',
  budget: 'Project budget',
  constraints: 'Project constraints',
  success_criteria: 'Success criteria',
} satisfies Record<RequirementCategory, string>;

const hinglishRequirementCategoryLabels = {
  project_overview: 'Project ka overview',
  objectives: 'Project ka goal',
  target_audience: 'Website kaun use karega',
  scope: 'Project mein kya hoga',
  functionality: 'Zaroori features',
  content: 'Content ki zaroorat',
  design: 'Design ki zaroorat',
  technical: 'Technical zaroorat',
  responsibilities: 'Kaun kya karega',
  timeline: 'Project ki deadline',
  budget: 'Project ka budget',
  constraints: 'Project ki limits',
  success_criteria: 'Kaam complete kab maana jayega',
} satisfies Record<RequirementCategory, string>;

export const requirementCategoryLabelsFor = (language: ContentLanguage) =>
  language === 'hinglish'
    ? hinglishRequirementCategoryLabels
    : requirementCategoryLabels;

export type EvidenceValidationResult = {
  originalRequest: string;
  requirements: Requirement[];
  exclusionRequirementIds: string[];
  clarificationSuggestions?: ReadonlyMap<
    string,
    SuggestedClarificationQuestion
  >;
};

export type ClientAnswerEvidenceSource = {
  id: string;
  answer: string;
};

const createDuplicateKey = (requirement: RawExtractedRequirement): string =>
  JSON.stringify({
    category: requirement.category,
    kind: requirement.kind,
    statement: requirement.statement,
    status: requirement.status,
  });

const mergeDuplicateEvidence = (
  retainedRequirement: RawExtractedRequirement,
  duplicateRequirement: RawExtractedRequirement,
): RawExtractedRequirement => {
  if (retainedRequirement.status === 'missing') {
    return retainedRequirement;
  }

  const sourceQuotations = [
    ...new Set([
      ...retainedRequirement.sourceQuotations,
      ...duplicateRequirement.sourceQuotations,
    ]),
  ];

  return {
    ...retainedRequirement,
    sourceQuotations,
  };
};

const consolidateExactDuplicates = (
  requirements: readonly RawExtractedRequirement[],
): RawExtractedRequirement[] => {
  const requirementsByKey = new Map<string, RawExtractedRequirement>();

  for (const requirement of requirements) {
    const duplicateKey = createDuplicateKey(requirement);
    const retainedRequirement = requirementsByKey.get(duplicateKey);

    if (retainedRequirement === undefined) {
      requirementsByKey.set(duplicateKey, requirement);
      continue;
    }

    requirementsByKey.set(
      duplicateKey,
      mergeDuplicateEvidence(retainedRequirement, requirement),
    );
  }

  return [...requirementsByKey.values()];
};

const locateEvidence = (
  originalRequest: string,
  quotation: string,
  clientAnswers: readonly ClientAnswerEvidenceSource[],
): Evidence | undefined => {
  if (quotation.trim().length === 0) {
    return undefined;
  }

  const startIndex = originalRequest.indexOf(quotation);

  if (startIndex === -1) {
    const matchingAnswer = clientAnswers.find(({ answer }) =>
      answer.includes(quotation),
    );

    return matchingAnswer === undefined
      ? undefined
      : {
          source: 'client_answer',
          clientAnswerId: matchingAnswer.id,
          excerpt: quotation,
        };
  }

  return {
    source: 'original_request',
    excerpt: quotation,
    startIndex,
    endIndex: startIndex + quotation.length,
  };
};

const createMissingRequirement = (
  id: string,
  category: RequirementCategory,
  language: ContentLanguage,
): Requirement =>
  requirementSchema.parse({
    id,
    category,
    label: requirementCategoryLabelsFor(language)[category],
    status: 'missing',
    value: TO_BE_CONFIRMED,
  });

const validateRequirement = (
  originalRequest: string,
  requirement: RawExtractedRequirement,
  id: string,
  clientAnswers: readonly ClientAnswerEvidenceSource[],
  language: ContentLanguage,
): Requirement => {
  if (requirement.status === 'missing') {
    return createMissingRequirement(id, requirement.category, language);
  }

  const matchingEvidence = requirement.sourceQuotations.flatMap((quotation) => {
    const evidence = locateEvidence(originalRequest, quotation, clientAnswers);
    return evidence === undefined ? [] : [evidence];
  });

  if (matchingEvidence.length === 0) {
    return createMissingRequirement(id, requirement.category, language);
  }

  const everyQuotationMatches =
    matchingEvidence.length === requirement.sourceQuotations.length;

  // Exact quotation matching establishes provenance, not semantic entailment.
  // Unclear items therefore remain unresolved even when every quotation exists.
  const status =
    requirement.status === 'confirmed' && everyQuotationMatches
      ? 'confirmed'
      : 'unclear';

  return requirementSchema.parse({
    id,
    category: requirement.category,
    label: requirementCategoryLabelsFor(language)[requirement.category],
    status,
    value: requirement.statement,
    evidence: matchingEvidence,
  });
};

export const validateRequirementEvidence = (
  originalRequest: string,
  extractedRequirements: readonly RawExtractedRequirement[],
  clientAnswers: readonly ClientAnswerEvidenceSource[] = [],
  language: ContentLanguage = 'english',
): EvidenceValidationResult => {
  const requirements: Requirement[] = [];
  const exclusionRequirementIds: string[] = [];
  const clarificationSuggestions = new Map<
    string,
    SuggestedClarificationQuestion
  >();

  for (const extractedRequirement of consolidateExactDuplicates(
    extractedRequirements,
  )) {
    const id = `requirement-${requirements.length + 1}`;
    const requirement = validateRequirement(
      originalRequest,
      extractedRequirement,
      id,
      clientAnswers,
      language,
    );

    requirements.push(requirement);

    if (
      extractedRequirement.suggestedClarificationQuestion !== null &&
      (extractedRequirement.status === 'missing' ||
        requirement.status !== 'missing')
    ) {
      clarificationSuggestions.set(
        id,
        extractedRequirement.suggestedClarificationQuestion,
      );
    }

    // The kind is extracted metadata. Downstream code must still treat the
    // requirement status and evidence as authoritative eligibility gates.
    if (
      extractedRequirement.kind === 'exclusion' &&
      requirement.status !== 'missing'
    ) {
      exclusionRequirementIds.push(id);
    }
  }

  return {
    originalRequest,
    requirements,
    exclusionRequirementIds,
    clarificationSuggestions,
  };
};
