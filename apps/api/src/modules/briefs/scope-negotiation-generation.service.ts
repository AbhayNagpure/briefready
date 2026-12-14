import { z } from 'zod';

import type { AnalyzeResponse } from '../../contracts/http/analyze.js';
import { scopeNegotiableRequirementIds } from '../../contracts/http/scope-negotiation-eligibility.js';
import {
  potentialScopeConflictSchema,
  scopeNegotiationForAnalysisSchema,
  scopeNegotiationProposalSchema,
  scopeNegotiationRequestSchema,
  type ScopeNegotiation,
  type ScopeNegotiationProposal,
} from '../../contracts/http/scope-negotiation.js';
import {
  StructuredCompletionError,
  requestStructuredJsonCompletion,
} from '../../integrations/structured-completion.js';
import {
  createScopeAnalysisFingerprint,
  detectScopeNegotiationFindings,
} from './scope-negotiation.service.js';
import { buildScopeNegotiationSystemPrompt } from './scope-negotiation.prompt.js';
import {
  countUnsupportedNumericClaims,
  normalizePunctuationAndSpaces,
} from './numeric-claim-validation.js';
import {
  recordScopeNegotiationDiagnostic,
  type ScopeNegotiationDiagnosticStage,
} from './scope-negotiation.diagnostics.js';

const rawPotentialConflictSchema = potentialScopeConflictSchema.omit({
  id: true,
  type: true,
});

export const rawScopeNegotiationResponseSchema = z
  .object({
    potentialConflicts: z.array(rawPotentialConflictSchema).max(5),
    proposals: z.array(scopeNegotiationProposalSchema).min(1).max(3),
  })
  .strict();

const generatedJsonSchema = z.toJSONSchema(rawScopeNegotiationResponseSchema, {
  target: 'draft-7',
});
delete generatedJsonSchema.$schema;

export const scopeNegotiationGenerationJsonSchema = generatedJsonSchema;

const MAX_SCOPE_NEGOTIATION_ATTEMPTS = 2;

const invalidResponse = (): StructuredCompletionError =>
  new StructuredCompletionError(
    'MALFORMED_RESPONSE',
    'The AI service returned an invalid scope negotiation response',
  );

const issuePaths = (
  issues: readonly { code: string; path: PropertyKey[] }[],
): string[] =>
  issues.map(
    ({ code, path }) => `${path.map(String).join('.') || '<root>'}:${code}`,
  );

const separatelyGroupedCategories = new Set([
  'budget',
  'timeline',
  'constraints',
  'technical',
]);

const buildNegotiationContext = (analysis: AnalyzeResponse): string => {
  const negotiableIds = scopeNegotiableRequirementIds(analysis);
  const summarize = ({
    id,
    category,
    status,
    value,
  }: AnalyzeResponse['requirements'][number]) => ({
    id,
    category,
    status,
    value: status === 'missing' ? null : value,
  });
  const prioritizableRequirements = analysis.requirements
    .filter(({ id }) => negotiableIds.has(id))
    .map(summarize);
  const supportingConfirmedRequirements = analysis.requirements
    .filter(
      ({ id, category, status }) =>
        status === 'confirmed' &&
        !negotiableIds.has(id) &&
        !separatelyGroupedCategories.has(category),
    )
    .map(summarize);
  const constraintDecisions = analysis.requirements
    .filter(
      ({ id, category }) =>
        !negotiableIds.has(id) && separatelyGroupedCategories.has(category),
    )
    .map(summarize);
  const unresolvedDecisions = analysis.requirements
    .filter(
      ({ category, status }) =>
        status !== 'confirmed' && !separatelyGroupedCategories.has(category),
    )
    .map(({ id, category, status, value }) => ({
      id,
      category,
      status,
      value: status === 'missing' ? null : value,
      question:
        analysis.clarificationQuestions.find(({ requirementIds }) =>
          requirementIds.includes(id),
        )?.question ?? null,
    }));

  return JSON.stringify({
    prioritizableRequirements,
    supportingConfirmedRequirements,
    constraintDecisions,
    confirmedConflictRequirementIds: analysis.requirements
      .filter(({ status }) => status === 'confirmed')
      .map(({ id }) => id),
    exclusions:
      analysis.brief.exclusions.status === 'confirmed'
        ? analysis.brief.exclusions.value
        : null,
    unresolvedDecisions,
  });
};

const proposalText = (proposal: ScopeNegotiationProposal): string =>
  [
    proposal.title,
    proposal.summary,
    ...proposal.tradeoffs.flatMap(({ benefit, compromise }) => [
      benefit,
      compromise,
    ]),
  ].join('\n');

const EXPLICIT_FEASIBILITY_GUARANTEE_PATTERN =
  /\b(?:guarantee(?:s|d|ing)?|assure(?:s|d)?|ensure(?:s|d)?\s+(?:the\s+)?(?:project\s+|scope\s+|work\s+)?(?:stays?|fits?|meets?|launches?|delivers?|is\s+delivered|on[- ]time|on[- ]schedule|within\s+budget)|saves?\s+money|improves?\s+confidence|zero\s+risk|no\s+risk\s+of\s+delay|pakka\s+(?:budget|time|deadline)\b|(?:budget\s+ke\s+andar|time\s+par\s+launch)\s+ho\s+jayega)\b/iu;

const CONDITIONAL_FEASIBILITY_MARKER_PATTERN =
  /\b(?:if|unless|depends?\s+on|depending\s+on|contingent|subject\s+to|assuming|assumption|whether|may|might|could|help(?:s|ing)?|risk|uncertain\w*|unknown|unconfirmed|pending|not\s+(?:yet\s+)?confirmed|can(?:not|'t)\s+guarantee|does\s+not\s+guarantee|doesn't\s+guarantee|without\s+confirming|agar|depend)\b/iu;

const UNCONDITIONAL_ACHIEVEMENT_PATTERN =
  /\b(?:meets?|will\s+meet|hits?|achieves?|keeps?\s+(?:the\s+)?(?:project|work|delivery|launch|timeline|cost|costs)\s+(?:within|under|on)|stays?\s+(?:within|under)|fits?\s+(?:within|inside|under)|delivers?\s+on[- ]?(?:time|schedule)|launches?\s+on[- ]?(?:time|schedule))\b[^.!?\n]{0,60}\b(?:budget|cost|costs|deadline|timeline|schedule|target|window)\b|\b(?:on[- ]time\s+(?:launch|delivery)|on[- ]schedule\s+(?:launch|delivery))\b/iu;

const BUDGET_EVIDENCE_PATTERN =
  /\b(?:budget|cost|costs|price|pricing|fee|rupees?|rs\.?|inr|usd|eur|afford\w*|cheap\w*|expensiv\w*)\b|₹|\$/iu;
const BUDGET_PRESSURE_EVIDENCE_PATTERN =
  /\b(?:pressure|tight|limit\w*|cap|capped|max(?:imum)?|strict|strain|stretch\w*|small\w*|low|afford\w*|maybe|or\s+more|if\s+needed)\b/iu;
const BUDGET_PRESSURE_CLAIM_PATTERN =
  /\b(?:budget\s+pressure|cost\s+pressure|tight(?:er)?\s+budget|budget\s+strain|over\s+budget|exceeds?(?:\s+the)?\s+budget|budget\s+crunch)\b/iu;

const TIMELINE_EVIDENCE_PATTERN =
  /\b(?:timeline|deadline|launch|deliver(?:y|ed)?|week|weeks|month|months|day|days|date|by\s+\p{L}+)\b/iu;
const TIMELINE_PRESSURE_EVIDENCE_PATTERN =
  /\b(?:pressure|tight|urgent\w*|asap|rush\w*|strict|quick\w*|fast|soon|maybe)\b/iu;
const TIMELINE_PRESSURE_CLAIM_PATTERN =
  /\b(?:deadline\s+pressure|timeline\s+pressure|time\s+pressure|tight(?:er)?\s+(?:deadline|timeline)|behind\s+schedule|schedule\s+strain)\b/iu;

const hasBudgetEvidence = (analysis: AnalyzeResponse): boolean =>
  analysis.brief.budget.status !== 'missing' ||
  analysis.requirements.some(
    (requirement) =>
      requirement.status !== 'missing' &&
      (requirement.category === 'budget' ||
        BUDGET_EVIDENCE_PATTERN.test(requirement.value)),
  );

const hasBudgetPressureEvidence = (
  analysis: AnalyzeResponse,
  conflicts: readonly z.infer<typeof rawPotentialConflictSchema>[],
): boolean => {
  if (
    analysis.brief.budget.status === 'unclear' ||
    conflicts.some(({ drivers }) => drivers.includes('budget'))
  ) {
    return true;
  }

  return analysis.requirements.some(
    (requirement) =>
      requirement.status !== 'missing' &&
      (requirement.category === 'budget' ||
        BUDGET_EVIDENCE_PATTERN.test(requirement.value)) &&
      (requirement.status === 'unclear' ||
        BUDGET_PRESSURE_EVIDENCE_PATTERN.test(requirement.value)),
  );
};

const hasTimelineEvidence = (analysis: AnalyzeResponse): boolean =>
  analysis.brief.timeline.status !== 'missing' ||
  analysis.requirements.some(
    (requirement) =>
      requirement.status !== 'missing' &&
      (requirement.category === 'timeline' ||
        TIMELINE_EVIDENCE_PATTERN.test(requirement.value)),
  );

const hasTimelinePressureEvidence = (
  analysis: AnalyzeResponse,
  conflicts: readonly z.infer<typeof rawPotentialConflictSchema>[],
): boolean => {
  if (
    analysis.brief.timeline.status === 'unclear' ||
    conflicts.some(({ drivers }) => drivers.includes('deadline'))
  ) {
    return true;
  }

  return analysis.requirements.some(
    (requirement) =>
      requirement.status !== 'missing' &&
      (requirement.category === 'timeline' ||
        TIMELINE_EVIDENCE_PATTERN.test(requirement.value)) &&
      (requirement.status === 'unclear' ||
        TIMELINE_PRESSURE_EVIDENCE_PATTERN.test(requirement.value)),
  );
};

const isNegatedGuarantee = (sentence: string): boolean =>
  /\b(?:can(?:not|'t)|does\s+not|doesn't|do\s+not|don't|will\s+not|won't|never|without)\s+(?:guarantee|assure|ensure)\b/iu.test(
    sentence,
  );

const collectFeasibilityIssues = (
  analysis: AnalyzeResponse,
  conflicts: readonly z.infer<typeof rawPotentialConflictSchema>[],
  proposals: readonly ScopeNegotiationProposal[],
): string[] => {
  const budgetKnown = hasBudgetEvidence(analysis);
  const budgetPressureSupported = hasBudgetPressureEvidence(
    analysis,
    conflicts,
  );
  const timelineKnown = hasTimelineEvidence(analysis);
  const timelinePressureSupported = hasTimelinePressureEvidence(
    analysis,
    conflicts,
  );

  const generatedTexts = [
    ...conflicts.map(({ summary }) => summary),
    ...proposals.map(proposalText),
  ];
  const issues = new Set<string>();

  for (const text of generatedTexts) {
    const sentences = normalizePunctuationAndSpaces(text)
      .split(/[.!?\n]+/u)
      .map((sentence) => sentence.trim())
      .filter((sentence) => sentence.length > 0);

    for (const sentence of sentences) {
      if (
        EXPLICIT_FEASIBILITY_GUARANTEE_PATTERN.test(sentence) &&
        !isNegatedGuarantee(sentence)
      ) {
        issues.add('feasibility_guarantee');
      }

      const isConditional =
        CONDITIONAL_FEASIBILITY_MARKER_PATTERN.test(sentence);
      if (UNCONDITIONAL_ACHIEVEMENT_PATTERN.test(sentence) && !isConditional) {
        issues.add('unconditional_budget_or_deadline_certainty');
      }

      if (
        BUDGET_PRESSURE_CLAIM_PATTERN.test(sentence) &&
        ((!budgetKnown &&
          !/\b(?:unknown|unconfirmed|missing)\b/iu.test(sentence)) ||
          (budgetKnown && !budgetPressureSupported && !isConditional))
      ) {
        issues.add('unsupported_budget_pressure');
      }

      if (
        TIMELINE_PRESSURE_CLAIM_PATTERN.test(sentence) &&
        ((!timelineKnown &&
          !/\b(?:unknown|unconfirmed|missing)\b/iu.test(sentence)) ||
          (timelineKnown && !timelinePressureSupported && !isConditional))
      ) {
        issues.add('unsupported_timeline_pressure');
      }
    }
  }

  return [...issues];
};

const unsupportedNumericClaimCount = (
  analysis: AnalyzeResponse,
  conflicts: readonly z.infer<typeof rawPotentialConflictSchema>[],
  proposals: readonly ScopeNegotiationProposal[],
): number => {
  const knownProjectText = [
    ...analysis.requirements.flatMap((requirement) =>
      requirement.status === 'missing' ? [] : [requirement.value],
    ),
    ...analysis.deliverables.flatMap(({ name, description }) => [
      name,
      description,
    ]),
    analysis.brief.scope.value,
    analysis.brief.exclusions.value,
    analysis.brief.constraints.value,
    analysis.brief.budget.value,
    analysis.brief.timeline.value,
  ].join('\n');
  return countUnsupportedNumericClaims(
    knownProjectText,
    [
      ...conflicts.map(({ summary }) => summary),
      ...proposals.map(proposalText),
    ].join('\n'),
  );
};

const hasValidConflictReferences = (
  analysis: AnalyzeResponse,
  conflicts: readonly z.infer<typeof rawPotentialConflictSchema>[],
): boolean => {
  const confirmedIds = new Set(
    analysis.requirements.flatMap(({ id, status }) =>
      status === 'confirmed' ? [id] : [],
    ),
  );

  return conflicts.every(({ requirementIds }) =>
    requirementIds.every((id) => confirmedIds.has(id)),
  );
};

type ScopeNegotiationValidationResult =
  | { readonly ok: true; readonly negotiation: ScopeNegotiation }
  | {
      readonly ok: false;
      readonly stage: ScopeNegotiationDiagnosticStage;
      readonly reason: string;
      readonly details: Readonly<
        Record<string, boolean | number | string | readonly string[]>
      >;
      readonly feedback: string;
    };

const priorityAssignmentGuidance = (
  allowedPriorityIds: readonly string[],
): string =>
  `Allowed prioritizable requirement IDs are ONLY: ${allowedPriorityIds.join(', ')}. Every proposal's priorities array must assign each listed allowed ID exactly once (no missing IDs, no duplicate IDs) and must NOT include any extra, invented, or non-prioritizable IDs (including IDs from supportingConfirmedRequirements, constraintDecisions, confirmedConflictRequirementIds, or unresolvedDecisions).`;

const validateScopeNegotiationCandidate = (
  analysis: AnalyzeResponse,
  allowedPriorityIds: readonly string[],
  deterministicFindings: ReturnType<typeof detectScopeNegotiationFindings>,
  response: unknown,
  attempt: number,
): ScopeNegotiationValidationResult => {
  const parsed = rawScopeNegotiationResponseSchema.safeParse(response);
  if (!parsed.success) {
    const paths = issuePaths(parsed.error.issues);
    const includesPriorityPath = paths.some((path) =>
      path.includes('priorities'),
    );
    return {
      ok: false,
      stage: 'response_schema_validation',
      reason: 'response_schema_invalid',
      details: { issuePaths: paths },
      feedback: includesPriorityPath
        ? `Previous JSON failed schema validation (${paths.slice(0, 6).join(', ')}). ${priorityAssignmentGuidance(allowedPriorityIds)}`
        : `Previous JSON failed schema validation (${paths.slice(0, 6).join(', ')}). Return one valid JSON object matching the exact schema.`,
    };
  }
  recordScopeNegotiationDiagnostic('response_schema_validation', 'passed', {
    attempt,
    proposalCount: parsed.data.proposals.length,
    conflictCount: parsed.data.potentialConflicts.length,
  });

  if (!hasValidConflictReferences(analysis, parsed.data.potentialConflicts)) {
    return {
      ok: false,
      stage: 'conflict_reference_validation',
      reason: 'conflict_references_unconfirmed_requirement',
      details: { conflictCount: parsed.data.potentialConflicts.length },
      feedback:
        'Previous potentialConflicts cited an unconfirmed or unknown requirement ID. In potentialConflicts, cite only IDs listed in confirmedConflictRequirementIds, or return potentialConflicts as [].',
    };
  }
  recordScopeNegotiationDiagnostic('conflict_reference_validation', 'passed', {
    attempt,
  });

  const unsupportedClaimCount = unsupportedNumericClaimCount(
    analysis,
    parsed.data.potentialConflicts,
    parsed.data.proposals,
  );
  if (unsupportedClaimCount > 0) {
    return {
      ok: false,
      stage: 'numeric_claim_validation',
      reason: 'unsupported_numeric_claim',
      details: { unsupportedClaimCount },
      feedback: `Previous response introduced ${unsupportedClaimCount} unsupported numbers, counts, ranges, amounts, durations, or IDs inside prose. Remove unconfirmed numbers, counts, ranges, and internal requirement IDs from all text fields.`,
    };
  }
  recordScopeNegotiationDiagnostic('numeric_claim_validation', 'passed', {
    attempt,
  });

  const feasibilityIssues = collectFeasibilityIssues(
    analysis,
    parsed.data.potentialConflicts,
    parsed.data.proposals,
  );
  if (feasibilityIssues.length > 0) {
    return {
      ok: false,
      stage: 'numeric_claim_validation',
      reason: 'unsupported_feasibility_claim',
      details: { issues: feasibilityIssues },
      feedback: `Previous response made unsupported feasibility guarantees or unsubstantiated budget/deadline pressure claims (${feasibilityIssues.join(', ')}). Never guarantee staying within budget, meeting a deadline, or launching on schedule, and do not assert budget or deadline pressure without supporting evidence in the project data. Distinguish confirmed facts, assumptions, trade-offs, and unknowns, and express feasibility conditionally with explicit dependencies (such as effort sizing, open questions, or client content readiness).`,
    };
  }

  const negotiation: ScopeNegotiation = {
    analysisFingerprint: createScopeAnalysisFingerprint(analysis),
    findings: [
      ...deterministicFindings,
      ...parsed.data.potentialConflicts.map((conflict, index) => ({
        id: `ai-conflict-${index + 1}`,
        type: 'potential_conflict' as const,
        ...conflict,
      })),
    ],
    proposals: parsed.data.proposals,
  };
  const validated = scopeNegotiationForAnalysisSchema.safeParse({
    analysis,
    negotiation,
  });

  if (!validated.success) {
    const paths = issuePaths(validated.error.issues);
    return {
      ok: false,
      stage: 'scope_negotiation_validation',
      reason: 'scope_negotiation_contract_invalid',
      details: { issuePaths: paths },
      feedback: `Previous proposals violated priority assignment constraints (${paths.slice(0, 6).join(', ')}). ${priorityAssignmentGuidance(allowedPriorityIds)}`,
    };
  }

  recordScopeNegotiationDiagnostic('scope_negotiation_validation', 'passed', {
    attempt,
    recovered: attempt > 1,
    proposalCount: validated.data.negotiation.proposals.length,
    findingCount: validated.data.negotiation.findings.length,
  });

  return { ok: true, negotiation: validated.data.negotiation };
};

export const generateScopeNegotiation = async (
  input: z.input<typeof scopeNegotiationRequestSchema>,
): Promise<ScopeNegotiation> => {
  const { analysis } = scopeNegotiationRequestSchema.parse(input);
  const allowedPriorityIds = [...scopeNegotiableRequirementIds(analysis)];
  const deterministicFindings = detectScopeNegotiationFindings(analysis);
  const context = buildNegotiationContext(analysis);

  if (allowedPriorityIds.length === 0) {
    throw new StructuredCompletionError(
      'INVALID_REQUEST',
      'Scope negotiation requires at least one confirmed deliverable',
    );
  }

  const systemInstructions = buildScopeNegotiationSystemPrompt(
    analysis.language,
    allowedPriorityIds,
  );
  let repairFeedback: string | undefined;

  for (
    let attempt = 1;
    attempt <= MAX_SCOPE_NEGOTIATION_ATTEMPTS;
    attempt += 1
  ) {
    let response: unknown;
    try {
      response = await requestStructuredJsonCompletion({
        systemInstructions,
        userMessages:
          repairFeedback === undefined ? [context] : [context, repairFeedback],
        responseSchema: {
          name: 'briefready_scope_negotiation',
          schema: scopeNegotiationGenerationJsonSchema,
        },
      });
    } catch (error) {
      const code =
        error instanceof StructuredCompletionError
          ? error.code
          : 'unexpected_completion_error';
      const parsingFailure =
        code === 'EMPTY_RESPONSE' || code === 'MALFORMED_RESPONSE';
      recordScopeNegotiationDiagnostic(
        parsingFailure ? 'structured_response_parsing' : 'provider_completion',
        'failed',
        { reason: code, attempt, retrying: false },
      );
      throw error;
    }

    recordScopeNegotiationDiagnostic('provider_completion', 'passed', {
      attempt,
    });
    recordScopeNegotiationDiagnostic('structured_response_parsing', 'passed', {
      attempt,
    });

    const validation = validateScopeNegotiationCandidate(
      analysis,
      allowedPriorityIds,
      deterministicFindings,
      response,
      attempt,
    );
    if (validation.ok) {
      return validation.negotiation;
    }

    const willRetry = attempt < MAX_SCOPE_NEGOTIATION_ATTEMPTS;
    recordScopeNegotiationDiagnostic(validation.stage, 'failed', {
      reason: validation.reason,
      ...validation.details,
      attempt,
      retrying: willRetry,
    });

    if (!willRetry) {
      throw invalidResponse();
    }

    repairFeedback = validation.feedback;
  }

  throw invalidResponse();
};
