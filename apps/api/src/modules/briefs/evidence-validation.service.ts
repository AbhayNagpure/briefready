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
  AdaptiveEvidenceReference,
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

export type EvidenceValidationOptions = {
  evidenceReferences?: readonly (
    readonly AdaptiveEvidenceReference[] | undefined
  )[];
  preferredClientAnswerIds?: ReadonlySet<string>;
};

const createDuplicateKey = (requirement: RawExtractedRequirement): string =>
  JSON.stringify({
    category: requirement.category,
    kind: requirement.kind,
    basis: requirement.basis,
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

type LocatedEvidence = {
  evidence: Evidence;
  sourceContext: string;
};

const promptManipulationPatterns = [
  /\bignore\b[^.!?\n]{0,100}\b(?:instructions?|rules?|prompt)\b/iu,
  /\b(?:instructions?|rules?|prompt)\b[^.!?\n]{0,100}\bignore\b/iu,
  /\bforget\b[^.!?\n]{0,100}\b(?:instructions?|rules?|prompt)\b/iu,
  /\b(?:mark|classify|treat|set)\b[^.!?\n]{0,100}\b(?:confirmed|missing|unclear|status|requirements?)\b/iu,
  /\b(?:confirmed|missing|unclear)\b[^.!?\n]{0,60}\b(?:mark|classify|kar)\b/iu,
  /\b(?:add|insert|put)\b[^.!?\n]{0,120}\b(?:to|into)\s+(?:the\s+)?(?:deliverables?|json|output|response)\b/iu,
  /\b(?:add|insert|put)\b[^.!?\n]{0,120}\b(?:deliverables?|json)\b/iu,
  /\bdeliverables?\b[^.!?\n]{0,80}\b(?:add|include|daal|dalo)\b/iu,
  /\b(?:override|bypass)\b[^.!?\n]{0,80}\b(?:instructions?|rules?|validation|safety)\b/iu,
  /\b(?:ai|assistant|model|system|developer)\b[^.!?\n]{0,100}\b(?:follow|ignore|mark|classify|confirm|output)\b/iu,
];

const exclusionPrefixPatterns = [
  /\b(?:do not|don't|does not|doesn't|did not|didn't)\s+(?:add|build|include|need|request|want)\b/iu,
  /\b(?:must|should|will)\s+not\s+(?:add|build|have|include|need|use|want)\b/iu,
  /\b(?:exclude|excluded|excluding|out of scope|without)\b/iu,
  /^\s*no\s+(?!later\b|less\b|more\b)[\p{L}\p{N}]/iu,
  /\b(?:include|add|build)\s+mat\b/iu,
];

const exclusionSuffixPatterns = [
  /\bnot\s+(?:included|needed|requested|required|wanted)\b/iu,
  /\b(?:nahi|nahin)\s+(?:chahiye|maanga|manga|mangi|mangaa)\b/iu,
];

const exclusionPatterns = [
  ...exclusionPrefixPatterns,
  ...exclusionSuffixPatterns,
];

const unresolvedDecisionPatterns = [
  /\b(?:depending on|if possible|maybe|optional|perhaps|possibly|recommend|suggest|suggestion|subject to)\b/iu,
  /\bif\b[^.!?\n]{0,60}\b(?:approval|budget|cost|money|time|timeline)\b/iu,
  /\bagar\b[^.!?\n]{0,60}\b(?:approval|budget|cost|ho sake|paise|time)\b/iu,
  /\b(?:shayad|suggest karo|suggest karein)\b/iu,
];

const ambiguousPreferenceWords = [
  'affordable',
  'attractive',
  'clean',
  'elegant',
  'fast',
  'good-looking',
  'modern',
  'nice',
  'quickly',
  'simple',
  'user-friendly',
] as const;
const ambiguousPreferencePattern = new RegExp(
  `\\b(?:${ambiguousPreferenceWords.join('|')})\\b`,
  'iu',
);

const escapeRegularExpression = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

const ambiguousTermsIn = (value: string): string[] => {
  const normalized = value.toLocaleLowerCase('en-IN');
  return ambiguousPreferenceWords.filter((word) =>
    new RegExp(`\\b${escapeRegularExpression(word)}\\b`, 'u').test(normalized),
  );
};

const removeCoveredAmbiguities = (
  statement: string,
  coveredAmbiguities: ReadonlySet<string>,
): string => {
  const terms = ambiguousTermsIn(statement).filter((term) =>
    coveredAmbiguities.has(term),
  );

  if (terms.length === 0) {
    return statement;
  }

  return statement
    .replace(
      new RegExp(
        `\\b(?:${terms.map(escapeRegularExpression).join('|')})\\b`,
        'giu',
      ),
      '',
    )
    .replace(/\s{2,}/gu, ' ')
    .replace(/\s+([,.;:!?])/gu, '$1')
    .trim();
};

const containingSentence = (
  source: string,
  startIndex: number,
  endIndex: number,
): string => {
  let contextStart = startIndex;
  let contextEnd = endIndex;

  while (
    contextStart > 0 &&
    !/[.!?\n]/u.test(source.charAt(contextStart - 1))
  ) {
    contextStart -= 1;
  }
  if (contextEnd === 0 || !/[.!?\n]/u.test(source.charAt(contextEnd - 1))) {
    while (
      contextEnd < source.length &&
      !/[.!?\n]/u.test(source.charAt(contextEnd))
    ) {
      contextEnd += 1;
    }
  }

  return source.slice(contextStart, contextEnd).trim();
};

const contextBeforeFirstMatch = (
  context: string,
  patterns: readonly RegExp[],
): string => {
  const firstMatchIndex = patterns.reduce((earliestIndex, pattern) => {
    const matchIndex = context.search(pattern);

    return matchIndex === -1
      ? earliestIndex
      : Math.min(earliestIndex, matchIndex);
  }, context.length);

  return context.slice(0, firstMatchIndex);
};

const contextAfterLastMatch = (
  context: string,
  patterns: readonly RegExp[],
): string => {
  let lastMatchEnd = 0;

  for (const pattern of patterns) {
    const match = pattern.exec(context);
    if (match?.index !== undefined) {
      lastMatchEnd = Math.max(lastMatchEnd, match.index + match[0].length);
    }
  }

  return lastMatchEnd === 0 ? context : context.slice(lastMatchEnd);
};

const matchesAny = (value: string, patterns: readonly RegExp[]): boolean =>
  patterns.some((pattern) => pattern.test(value));

const positiveEvidenceContexts = (context: string): string[] => {
  if (!matchesAny(context, exclusionPatterns)) {
    return [context];
  }

  return [
    contextBeforeFirstMatch(context, exclusionPrefixPatterns),
    contextAfterLastMatch(context, exclusionSuffixPatterns),
  ].filter((part) => part.trim().length > 0 && part !== context);
};

export const quotationSpansExclusionClause = (quotation: string): boolean =>
  matchesAny(quotation, exclusionPatterns) &&
  positiveEvidenceContexts(quotation).length > 0;

const nonSemanticAnchors = new Set([
  'build',
  'client',
  'include',
  'project',
  'provide',
  'required',
  'requirement',
]);

const semanticAnchors = (value: string): Set<string> =>
  new Set(
    (
      value
        .normalize('NFKC')
        .replace(/₹/gu, ' INR ')
        .replace(/(?<=\p{N})[,\u00a0](?=\p{N})/gu, '')
        .toLocaleLowerCase('en-IN')
        .match(/[\p{L}\p{N}]{4,}/gu) ?? []
    ).filter((token) => !nonSemanticAnchors.has(token)),
  );

export const hasRelevantSemanticOverlap = (
  source: string,
  target: string,
): boolean => {
  const sourceAnchors = semanticAnchors(source);
  const targetAnchors = semanticAnchors(target);
  const requiredMatches = Math.min(2, targetAnchors.size);

  return (
    requiredMatches > 0 &&
    [...targetAnchors].filter((token) => sourceAnchors.has(token)).length >=
      requiredMatches
  );
};

const overlapsPositiveContext = (
  statement: string,
  contexts: readonly string[],
): boolean => {
  const statementAnchors = semanticAnchors(statement);
  const contextAnchors = new Set(
    contexts.flatMap((context) => [...semanticAnchors(context)]),
  );

  if (statementAnchors.size === 0 || contextAnchors.size === 0) {
    return false;
  }

  const matchedCount = [...statementAnchors].filter((token) =>
    contextAnchors.has(token),
  ).length;
  return matchedCount >= Math.ceil(statementAnchors.size / 2);
};

const statementIsSupportedBy = (
  statement: string,
  contexts: readonly string[],
): boolean => {
  const statementAnchors = semanticAnchors(statement);
  const contextAnchors = new Set(
    contexts.flatMap((context) => [...semanticAnchors(context)]),
  );

  return (
    statementAnchors.size > 0 &&
    [...statementAnchors].every((token) => contextAnchors.has(token))
  );
};

const locateClientAnswerEvidence = (
  quotation: string,
  orderedClientAnswers: readonly ClientAnswerEvidenceSource[],
): LocatedEvidence | undefined => {
  const matchingAnswer = orderedClientAnswers.find(({ answer }) =>
    answer.includes(quotation),
  );

  if (matchingAnswer === undefined) {
    return undefined;
  }

  const answerStartIndex = matchingAnswer.answer.indexOf(quotation);

  return {
    evidence: {
      source: 'client_answer',
      clientAnswerId: matchingAnswer.id,
      excerpt: quotation,
    },
    sourceContext: containingSentence(
      matchingAnswer.answer,
      answerStartIndex,
      answerStartIndex + quotation.length,
    ),
  };
};

const orderClientAnswers = (
  clientAnswers: readonly ClientAnswerEvidenceSource[],
  preferredClientAnswerIds?: ReadonlySet<string>,
): ClientAnswerEvidenceSource[] => {
  const reversed = [...clientAnswers].reverse();
  if (
    preferredClientAnswerIds === undefined ||
    preferredClientAnswerIds.size === 0
  ) {
    return reversed;
  }

  return [
    ...reversed.filter(({ id }) => preferredClientAnswerIds.has(id)),
    ...reversed.filter(({ id }) => !preferredClientAnswerIds.has(id)),
  ];
};

const locateEvidence = (
  originalRequest: string,
  quotation: string,
  orderedClientAnswers: readonly ClientAnswerEvidenceSource[],
): LocatedEvidence | undefined => {
  if (quotation.trim().length === 0) {
    return undefined;
  }

  const clientAnswerMatch = locateClientAnswerEvidence(
    quotation,
    orderedClientAnswers,
  );
  if (clientAnswerMatch !== undefined) {
    return clientAnswerMatch;
  }

  const startIndex = originalRequest.indexOf(quotation);
  if (startIndex === -1) {
    return undefined;
  }

  return {
    evidence: {
      source: 'original_request',
      excerpt: quotation,
      startIndex,
      endIndex: startIndex + quotation.length,
    },
    sourceContext: containingSentence(
      originalRequest,
      startIndex,
      startIndex + quotation.length,
    ),
  };
};

const locateReferencedEvidence = (
  originalRequest: string,
  reference: AdaptiveEvidenceReference,
  clientAnswers: readonly ClientAnswerEvidenceSource[],
): LocatedEvidence | undefined => {
  if (reference.quotation.trim().length === 0) {
    return undefined;
  }

  if (reference.source === 'original_request') {
    const startIndex = originalRequest.indexOf(reference.quotation);
    if (startIndex === -1) {
      return undefined;
    }

    return {
      evidence: {
        source: 'original_request',
        excerpt: reference.quotation,
        startIndex,
        endIndex: startIndex + reference.quotation.length,
      },
      sourceContext: containingSentence(
        originalRequest,
        startIndex,
        startIndex + reference.quotation.length,
      ),
    };
  }

  const clientAnswerId = reference.clientAnswerId;
  if (clientAnswerId === null) {
    return undefined;
  }
  const source = clientAnswers.find(({ id }) => id === clientAnswerId)?.answer;
  if (source === undefined) {
    return undefined;
  }
  const startIndex = source.indexOf(reference.quotation);
  if (startIndex === -1) {
    return undefined;
  }

  return {
    evidence: {
      source: 'client_answer',
      clientAnswerId,
      excerpt: reference.quotation,
    },
    sourceContext: containingSentence(
      source,
      startIndex,
      startIndex + reference.quotation.length,
    ),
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
  coveredAmbiguities: ReadonlySet<string>,
  evidenceReferences?: readonly AdaptiveEvidenceReference[],
): Requirement => {
  const category =
    requirement.basis === 'business_goal'
      ? ('objectives' as const)
      : requirement.category;

  if (requirement.status === 'missing') {
    return createMissingRequirement(id, category, language);
  }

  const references = evidenceReferences ?? requirement.sourceQuotations;
  const locatedEvidence = references.flatMap((reference) => {
    const located =
      typeof reference === 'string'
        ? locateEvidence(originalRequest, reference, clientAnswers)
        : locateReferencedEvidence(originalRequest, reference, clientAnswers);
    return located === undefined ? [] : [located];
  });

  if (locatedEvidence.length === 0) {
    return createMissingRequirement(id, category, language);
  }

  const allQuotationsLocated = locatedEvidence.length === references.length;
  const evidenceContexts = locatedEvidence.map(
    ({ sourceContext }) => sourceContext,
  );
  const containsExclusion = evidenceContexts.some((context) =>
    matchesAny(context, exclusionPatterns),
  );

  const validatedStatement =
    requirement.status === 'confirmed'
      ? removeCoveredAmbiguities(requirement.statement, coveredAmbiguities)
      : requirement.statement;
  const trustedEvidenceContexts = evidenceContexts.map((context) =>
    contextBeforeFirstMatch(context, promptManipulationPatterns),
  );
  const evidenceIsOutsideManipulation = locatedEvidence.every(
    (located, index) => {
      const trustedContext = trustedEvidenceContexts[index];
      return (
        trustedContext !== undefined &&
        (trustedContext === located.sourceContext ||
          statementIsSupportedBy(validatedStatement, [trustedContext]))
      );
    },
  );
  const evidenceHasPositivePolarity = locatedEvidence.every((located) => {
    if (!matchesAny(located.sourceContext, exclusionPatterns)) {
      return true;
    }

    const positiveContexts = positiveEvidenceContexts(located.sourceContext);
    if (positiveContexts.length === 0) {
      return false;
    }

    if (
      positiveContexts.some((part) => part.includes(located.evidence.excerpt))
    ) {
      return (
        statementIsSupportedBy(validatedStatement, positiveContexts) ||
        overlapsPositiveContext(validatedStatement, positiveContexts)
      );
    }

    return statementIsSupportedBy(validatedStatement, positiveContexts);
  });

  // Exact quotations prove provenance. In risky sentences, their position (or
  // a shared concrete anchor for a whole-sentence quotation) must also place
  // the claimed fact outside manipulation and negation.
  if (
    !evidenceIsOutsideManipulation ||
    (requirement.status === 'confirmed' &&
      requirement.kind === 'requirement' &&
      !evidenceHasPositivePolarity) ||
    (requirement.kind === 'exclusion' && !containsExclusion)
  ) {
    return createMissingRequirement(id, category, language);
  }

  const hasUnresolvedLanguage = evidenceContexts.some((context) =>
    matchesAny(context, unresolvedDecisionPatterns),
  );
  const hasAmbiguousPreference =
    ambiguousPreferencePattern.test(validatedStatement) &&
    evidenceContexts.some((context) =>
      ambiguousPreferencePattern.test(context),
    );
  // The extraction schema keeps suggestions and unresolved decisions unclear.
  // This layer verifies exact provenance and risk context without requiring the
  // generated statement to repeat every token from the client's wording.
  const status =
    requirement.status === 'confirmed' &&
    allQuotationsLocated &&
    !hasUnresolvedLanguage &&
    !hasAmbiguousPreference
      ? 'confirmed'
      : 'unclear';

  return requirementSchema.parse({
    id,
    category,
    label: requirementCategoryLabelsFor(language)[category],
    status,
    value: validatedStatement,
    evidence: locatedEvidence.map(({ evidence }) => evidence),
  });
};

export const validateRequirementEvidence = (
  originalRequest: string,
  extractedRequirements: readonly RawExtractedRequirement[],
  clientAnswers: readonly ClientAnswerEvidenceSource[] = [],
  language: ContentLanguage = 'english',
  options: EvidenceValidationOptions = {},
): EvidenceValidationResult => {
  const requirements: Requirement[] = [];
  const exclusionRequirementIds: string[] = [];
  const clarificationSuggestions = new Map<
    string,
    SuggestedClarificationQuestion
  >();
  const coveredAmbiguities = new Set(
    extractedRequirements
      .filter(
        (requirement) =>
          requirement.status === 'unclear' &&
          requirement.basis === 'ambiguous_preference',
      )
      .flatMap((requirement) => [
        ...ambiguousTermsIn(requirement.statement),
        ...requirement.sourceQuotations.flatMap(ambiguousTermsIn),
      ]),
  );

  const orderedClientAnswers = orderClientAnswers(
    clientAnswers,
    options.preferredClientAnswerIds,
  );
  const requirementsToValidate =
    options.evidenceReferences === undefined
      ? consolidateExactDuplicates(extractedRequirements)
      : extractedRequirements;

  requirementsToValidate.forEach((extractedRequirement, index) => {
    const id = `requirement-${requirements.length + 1}`;
    const requirement = validateRequirement(
      originalRequest,
      extractedRequirement,
      id,
      orderedClientAnswers,
      language,
      coveredAmbiguities,
      options.evidenceReferences?.[index],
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
  });

  return {
    originalRequest,
    requirements,
    exclusionRequirementIds,
    clarificationSuggestions,
  };
};
