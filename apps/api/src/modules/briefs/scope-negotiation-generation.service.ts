import { z } from 'zod';

import type { AnalyzeResponse } from '../../contracts/http/analyze.js';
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
import { introducesUnsupportedNumericClaims } from './numeric-claim-validation.js';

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

const invalidResponse = (): StructuredCompletionError =>
  new StructuredCompletionError(
    'MALFORMED_RESPONSE',
    'The AI service returned an invalid scope negotiation response',
  );

const negotiableRequirementIds = (analysis: AnalyzeResponse): Set<string> =>
  new Set(
    analysis.deliverables.flatMap(({ requirementIds }) => requirementIds),
  );

const separatelyGroupedCategories = new Set([
  'budget',
  'timeline',
  'constraints',
  'technical',
]);

const buildNegotiationContext = (
  analysis: AnalyzeResponse,
  deterministicFindings: ScopeNegotiation['findings'],
): string => {
  const negotiableIds = negotiableRequirementIds(analysis);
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
    exclusions: analysis.brief.exclusions,
    unresolvedDecisions,
    deterministicFindings,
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

const responseIntroducesNumbers = (
  analysis: AnalyzeResponse,
  conflicts: readonly z.infer<typeof rawPotentialConflictSchema>[],
  proposals: readonly ScopeNegotiationProposal[],
): boolean => {
  const knownProjectText = [
    ...analysis.requirements.flatMap((requirement) =>
      requirement.status === 'missing' ? [] : [requirement.value],
    ),
    analysis.brief.scope.value,
    analysis.brief.exclusions.value,
    analysis.brief.constraints.value,
    analysis.brief.budget.value,
    analysis.brief.timeline.value,
  ].join('\n');
  return introducesUnsupportedNumericClaims(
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

export const generateScopeNegotiation = async (
  input: z.input<typeof scopeNegotiationRequestSchema>,
): Promise<ScopeNegotiation> => {
  const { analysis } = scopeNegotiationRequestSchema.parse(input);
  const deterministicFindings = detectScopeNegotiationFindings(analysis);
  const context = buildNegotiationContext(analysis, deterministicFindings);

  if (negotiableRequirementIds(analysis).size === 0) {
    throw new StructuredCompletionError(
      'INVALID_REQUEST',
      'Scope negotiation requires at least one confirmed deliverable',
    );
  }

  const response = await requestStructuredJsonCompletion({
    systemInstructions: buildScopeNegotiationSystemPrompt(analysis.language),
    userMessages: [context],
    responseSchema: {
      name: 'briefready_scope_negotiation',
      schema: scopeNegotiationGenerationJsonSchema,
    },
  });
  const parsed = rawScopeNegotiationResponseSchema.safeParse(response);

  if (
    !parsed.success ||
    !hasValidConflictReferences(analysis, parsed.data.potentialConflicts) ||
    responseIntroducesNumbers(
      analysis,
      parsed.data.potentialConflicts,
      parsed.data.proposals,
    )
  ) {
    throw invalidResponse();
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
    throw invalidResponse();
  }

  return validated.data.negotiation;
};
