import type { ClarificationQuestion } from '../../contracts/http/brief.js';
import type { ClientAnswerRecord } from '../../contracts/http/clarify.js';
import type { ContentLanguage } from '../../contracts/http/common.js';
import type { Requirement } from '../../contracts/http/requirements.js';
import {
  StructuredCompletionError,
  requestStructuredJsonCompletion,
} from '../../integrations/structured-completion.js';
import {
  buildAdaptiveRequirementClarificationSystemPrompt,
  buildRequirementClarificationSystemPrompt,
  buildRequirementExtractionSystemPrompt,
} from './requirement-extraction.prompt.js';
import {
  adaptiveRequirementExtractionJsonSchema,
  adaptiveRequirementExtractionResponseSchema,
  rawRequirementExtractionJsonSchema,
  rawRequirementExtractionResponseSchema,
  type AdaptiveExtractedRequirement,
  type RawExtractedRequirement,
} from './requirement-extraction-response.schema.js';
import { recordAdaptiveDiagnostic } from './adaptive-interview.diagnostics.js';
import { quotationSpansExclusionClause } from './evidence-validation.service.js';
import { recordExtractionDiagnostic } from './requirement-extraction.diagnostics.js';

const MAX_EXTRACTION_ATTEMPTS = 2;

const requirementExtractionResponseSchema = {
  name: 'briefready_requirement_extraction',
  schema: rawRequirementExtractionJsonSchema,
};

const adaptiveRequirementExtractionResponse = {
  name: 'briefready_adaptive_requirement_extraction',
  schema: adaptiveRequirementExtractionJsonSchema,
};

const MAX_ADAPTIVE_CONTEXT_MESSAGE_LENGTH = 48_000;

export class AdaptiveContextValidationError extends Error {
  readonly code = 'VALIDATION_ERROR' as const;
  readonly details: readonly {
    readonly path: readonly (string | number)[];
    readonly message: string;
  }[];

  constructor(
    path: readonly (string | number)[],
    message = 'Adaptive interview context exceeds the supported size',
  ) {
    super(message);
    this.name = 'AdaptiveContextValidationError';
    this.details = [
      {
        path,
        message:
          'Combined brief details and interview answer history exceed the 48,000-character adaptive interview context limit.',
      },
    ];
  }
}

export type RequirementExtractionClientAnswer = {
  id?: string;
  question: string;
  answer: string;
};

export type AdaptiveExtractionContext = {
  requirements: readonly Requirement[];
  answerHistory: readonly ClientAnswerRecord[];
  remainingQuestions: readonly ClarificationQuestion[];
  skippedQuestions: readonly {
    requirementId: string;
    questionKey: string;
  }[];
  activeRequirementId: string;
  activeQuestionId: string;
  activeQuestionRequirementIds: readonly string[];
};

export type RequirementExtractionOptions = {
  adaptiveContext?: AdaptiveExtractionContext;
};

const prioritizeById = <Item extends { id: string }>(
  items: readonly Item[],
  activeId: string,
): Item[] => [
  ...items.filter(({ id }) => id === activeId),
  ...items.filter(({ id }) => id !== activeId),
];

const buildAdaptiveContextMessage = (
  context: AdaptiveExtractionContext,
): string => {
  const activeQuestion = context.remainingQuestions.find(
    ({ id }) => id === context.activeQuestionId,
  );
  const serializedContext = JSON.stringify({
    active: {
      requirementId: context.activeRequirementId,
      questionId: context.activeQuestionId,
      question: activeQuestion?.question,
      priority: activeQuestion?.priority,
      requirementIds: context.activeQuestionRequirementIds,
    },
    requirements: prioritizeById(
      context.requirements,
      context.activeRequirementId,
    ).map(({ id, category, status, value }) => ({
      id,
      category,
      status,
      value,
    })),
    previousAnswers: context.answerHistory.map(({ id, question, answer }) => ({
      id,
      question,
      answer,
    })),
    remainingDecisions: prioritizeById(
      context.remainingQuestions,
      context.activeQuestionId,
    )
      .filter(({ id }) => id !== context.activeQuestionId)
      .map(({ id, question, priority, requirementIds }) => ({
        id,
        question,
        priority,
        requirementIds,
      })),
    skippedQuestions: context.skippedQuestions.map(
      ({ requirementId, questionKey }) => ({
        requirementId,
        question: questionKey,
      }),
    ),
  });
  const message = `Adaptive interview context JSON:\n${serializedContext}`;

  if (message.length > MAX_ADAPTIVE_CONTEXT_MESSAGE_LENGTH) {
    throw new AdaptiveContextValidationError(
      context.answerHistory.length > 0
        ? ['snapshot', 'answerHistory']
        : ['previousAnalysis'],
    );
  }

  return message;
};

const formatClientAnswer = (
  { id, question, answer }: RequirementExtractionClientAnswer,
  language: ContentLanguage,
): string => {
  const sourceLabel = id === undefined ? '' : ` [source id: ${id}]`;
  return language === 'hinglish'
    ? `Sawaal${sourceLabel}: ${question}\nClient ka answer: ${answer}`
    : `Clarification question${sourceLabel}: ${question}\nClient answer: ${answer}`;
};

const malformedResponse = (): never => {
  throw new StructuredCompletionError(
    'MALFORMED_RESPONSE',
    'The AI service returned an invalid requirement extraction response',
  );
};

const issuePaths = (
  issues: readonly { path: PropertyKey[]; code: string }[],
): string[] =>
  issues.map(
    ({ path, code }) => `${path.map(String).join('.') || '<root>'}:${code}`,
  );

const UNCLEAR_BASES = new Set([
  'implementation_suggestion',
  'ambiguous_preference',
  'unresolved_decision',
]);

const inspectRawRequirementItems = (response: unknown): string[] => {
  if (
    typeof response !== 'object' ||
    response === null ||
    !Array.isArray((response as { requirements?: unknown }).requirements)
  ) {
    return ['Response must contain a non-empty requirements array.'];
  }

  const items = (response as { requirements: unknown[] }).requirements;
  if (items.length === 0) {
    return ['requirements array must contain at least 1 item.'];
  }

  const hints: string[] = [];
  items.forEach((rawItem, index) => {
    if (typeof rawItem !== 'object' || rawItem === null || hints.length >= 4) {
      return;
    }

    const item = rawItem as Record<string, unknown>;
    const status = typeof item.status === 'string' ? item.status : undefined;
    const kind = typeof item.kind === 'string' ? item.kind : undefined;
    const basis = typeof item.basis === 'string' ? item.basis : undefined;
    const quotationsCount = Array.isArray(item.sourceQuotations)
      ? item.sourceQuotations.length
      : Array.isArray(item.evidenceReferences)
        ? item.evidenceReferences.length
        : undefined;
    const question =
      typeof item.suggestedClarificationQuestion === 'object' &&
      item.suggestedClarificationQuestion !== null
        ? (item.suggestedClarificationQuestion as Record<string, unknown>)
        : null;
    const answerCount = Array.isArray(question?.suggestedAnswers)
      ? question.suggestedAnswers.length
      : undefined;

    if (status === 'confirmed') {
      if (kind === 'exclusion' && basis !== 'explicit_exclusion') {
        hints.push(
          `Item ${index}: kind="exclusion" with status="confirmed" must use basis="explicit_exclusion".`,
        );
      } else if (
        kind === 'requirement' &&
        basis !== 'explicit_requirement' &&
        basis !== 'business_goal'
      ) {
        hints.push(
          `Item ${index}: status="confirmed" kind="requirement" must use basis="explicit_requirement" or "business_goal".`,
        );
      } else if (quotationsCount === 0) {
        hints.push(
          `Item ${index}: status="confirmed" requires at least 1 source quotation.`,
        );
      } else if (question !== null) {
        hints.push(
          `Item ${index}: status="confirmed" requires suggestedClarificationQuestion=null.`,
        );
      }
    } else if (status === 'unclear') {
      if (basis === undefined || !UNCLEAR_BASES.has(basis)) {
        hints.push(
          `Item ${index}: status="unclear" must use basis="implementation_suggestion", "ambiguous_preference", or "unresolved_decision".`,
        );
      } else if (quotationsCount === 0) {
        hints.push(
          `Item ${index}: status="unclear" requires at least 1 source quotation.`,
        );
      } else if (question === null || answerCount !== 3) {
        hints.push(
          `Item ${index}: status="unclear" requires suggestedClarificationQuestion with exactly 3 suggestedAnswers.`,
        );
      }
    } else if (status === 'missing') {
      if (kind !== 'requirement' || basis !== 'missing_decision') {
        hints.push(
          `Item ${index}: status="missing" must use kind="requirement" and basis="missing_decision".`,
        );
      } else if (quotationsCount !== 0) {
        hints.push(
          `Item ${index}: status="missing" must have 0 quotations/evidenceReferences.`,
        );
      } else if (question === null || answerCount !== 3) {
        hints.push(
          `Item ${index}: status="missing" requires suggestedClarificationQuestion with exactly 3 suggestedAnswers.`,
        );
      }
    }
  });

  return hints;
};

type AdaptiveValidationFailure = {
  readonly ok: false;
  readonly stage:
    'response_schema_validation' | 'requirement_reference_validation';
  readonly reason: string;
  readonly details: Readonly<
    Record<string, number | string | readonly string[]>
  >;
  readonly feedback: string;
};

type AdaptiveValidationResult =
  | {
      readonly ok: true;
      readonly requirements: AdaptiveExtractedRequirement[];
      readonly targetCount: number;
      readonly discoveredMissingDecisionCount: number;
    }
  | AdaptiveValidationFailure;

const validateAdaptiveReferences = (
  requirements: readonly AdaptiveExtractedRequirement[],
  clientRequest: string,
  context: AdaptiveExtractionContext,
  currentAnswers: readonly RequirementExtractionClientAnswer[],
):
  | {
      readonly ok: true;
      readonly targetCount: number;
      readonly discoveredMissingDecisionCount: number;
    }
  | AdaptiveValidationFailure => {
  const requirementsById = new Map(
    context.requirements.map((requirement) => [requirement.id, requirement]),
  );
  const activeTargets = new Set(context.activeQuestionRequirementIds);
  const currentAnswerIds = new Set(
    currentAnswers.flatMap(({ id }) => (id === undefined ? [] : [id])),
  );
  const knownAnswerById = new Map<string, string>([
    ...context.answerHistory.map(({ id, answer }) => [id, answer] as const),
    ...currentAnswers.flatMap(({ id, answer }) =>
      id === undefined ? [] : ([[id, answer]] as const),
    ),
  ]);
  const knownAnswerIds = new Set(knownAnswerById.keys());
  let discoveredMissingDecisions = 0;
  const targetedRequirementIds = new Set<string>();
  const failReference = (
    reason: string,
    feedback: string,
    details: Readonly<Record<string, number | string | readonly string[]>> = {},
  ): AdaptiveValidationFailure => ({
    ok: false,
    stage: 'requirement_reference_validation',
    reason,
    details,
    feedback,
  });

  for (const requirement of requirements) {
    const target =
      requirement.targetRequirementId === null
        ? undefined
        : requirementsById.get(requirement.targetRequirementId);
    if (requirement.targetRequirementId !== null && target === undefined) {
      return failReference(
        'unknown_target_requirement',
        'Previous response referenced an unknown targetRequirementId. Use only IDs present in context.requirements, or operation="discover" with targetRequirementId=null.',
      );
    }
    if (target !== undefined && target.category !== requirement.category) {
      return failReference(
        'target_category_mismatch',
        'Previous response changed the category of targetRequirementId. Keep category identical to the targeted requirement.',
      );
    }
    if (requirement.operation === 'resolve' && target?.status === 'confirmed') {
      return failReference(
        'resolve_target_already_confirmed',
        'Previous response used operation="resolve" on an already confirmed requirement. Use operation="correct" only for explicit client corrections.',
      );
    }
    if (
      requirement.operation === 'resolve' &&
      !activeTargets.has(requirement.targetRequirementId ?? '')
    ) {
      return failReference(
        'resolve_target_outside_active_question',
        'Previous response used operation="resolve" outside active.requirementIds. Only resolve targets in active.requirementIds.',
      );
    }

    if (requirement.targetRequirementId !== null) {
      if (targetedRequirementIds.has(requirement.targetRequirementId)) {
        return failReference(
          'duplicate_target_operation',
          'Previous response emitted multiple operations for the same targetRequirementId. Emit at most one operation per requirement ID.',
        );
      }
      targetedRequirementIds.add(requirement.targetRequirementId);
    }

    const answerReferences = requirement.evidenceReferences.filter(
      (reference) => reference.source === 'client_answer',
    );
    if (
      answerReferences.some(
        ({ clientAnswerId }) =>
          clientAnswerId === null || !knownAnswerIds.has(clientAnswerId),
      )
    ) {
      return failReference(
        'unknown_client_answer_reference',
        'Previous response referenced an unknown clientAnswerId. Use only exact supplied clientAnswerId values for client_answer evidence.',
      );
    }
    const missingQuotationSource = requirement.evidenceReferences.some(
      (reference) => {
        if (reference.source === 'original_request') {
          return !clientRequest.includes(reference.quotation);
        }
        const sourceAnswer =
          reference.clientAnswerId === null
            ? undefined
            : knownAnswerById.get(reference.clientAnswerId);
        return (
          sourceAnswer === undefined ||
          !sourceAnswer.includes(reference.quotation)
        );
      },
    );
    if (missingQuotationSource) {
      return failReference(
        'evidence_quotation_not_found',
        `Previous evidenceReferences included a quotation not found verbatim in its declared source. Copy every quotation character-for-character from the declared source message (current answer source id: ${[...currentAnswerIds].join(', ') || 'current answer id'}).`,
      );
    }
    if (
      requirement.kind === 'requirement' &&
      requirement.status !== 'missing' &&
      requirement.evidenceReferences.some(({ quotation }) =>
        quotationSpansExclusionClause(quotation),
      )
    ) {
      return failReference(
        'evidence_quotation_spans_exclusion',
        'Previous evidenceReferences quotation included a negative or exclusion clause for a positive requirement. Quote ONLY the specific positive phrase supporting the requirement, excluding any "do not / no / without" clause.',
      );
    }
    if (
      (requirement.operation !== 'discover' ||
        requirement.status !== 'missing') &&
      !answerReferences.some(
        ({ clientAnswerId }) =>
          clientAnswerId !== null && currentAnswerIds.has(clientAnswerId),
      )
    ) {
      return failReference(
        'missing_current_answer_evidence',
        `Previous non-missing update lacked evidence from the current answer. Include a client_answer evidenceReference with the supplied current source id (${[...currentAnswerIds].join(', ') || 'current answer id'}).`,
      );
    }

    if (
      requirement.operation === 'discover' &&
      requirement.status === 'missing'
    ) {
      discoveredMissingDecisions += 1;
      if (discoveredMissingDecisions > 3) {
        return failReference(
          'too_many_discovered_missing_decisions',
          'Previous response discovered more than 3 missing decisions. Return at most 3 discovered missing decisions.',
          { count: discoveredMissingDecisions },
        );
      }
    }
  }

  return {
    ok: true,
    targetCount: targetedRequirementIds.size,
    discoveredMissingDecisionCount: discoveredMissingDecisions,
  };
};

const validateAdaptiveResponse = (
  response: unknown,
  clientRequest: string,
  context: AdaptiveExtractionContext,
  currentAnswers: readonly RequirementExtractionClientAnswer[],
): AdaptiveValidationResult => {
  const result =
    adaptiveRequirementExtractionResponseSchema.safeParse(response);
  if (!result.success) {
    const paths = issuePaths(result.error.issues);
    const hints = inspectRawRequirementItems(response);
    return {
      ok: false,
      stage: 'response_schema_validation',
      reason: 'adaptive_response_schema_invalid',
      details: { issuePaths: paths },
      feedback: [
        `Previous JSON violated adaptive schema rules (${paths.slice(0, 6).join(', ')}).`,
        ...hints,
        'Ensure targetRequirementId matches operation (non-null for resolve/correct/conflict; null for discover) and return valid status/basis/evidenceReferences combinations.',
      ].join(' '),
    };
  }

  const refValidation = validateAdaptiveReferences(
    result.data.requirements,
    clientRequest,
    context,
    currentAnswers,
  );
  if (!refValidation.ok) {
    return refValidation;
  }

  return {
    ok: true,
    requirements: result.data.requirements,
    targetCount: refValidation.targetCount,
    discoveredMissingDecisionCount:
      refValidation.discoveredMissingDecisionCount,
  };
};

export function extractRequirements(
  clientRequest: string,
  clientAnswers: readonly RequirementExtractionClientAnswer[],
  language: ContentLanguage,
  options: { adaptiveContext: AdaptiveExtractionContext },
): Promise<AdaptiveExtractedRequirement[]>;
export function extractRequirements(
  clientRequest: string,
  clientAnswers?: readonly RequirementExtractionClientAnswer[],
  language?: ContentLanguage,
  options?: RequirementExtractionOptions,
): Promise<RawExtractedRequirement[]>;
export async function extractRequirements(
  clientRequest: string,
  clientAnswers: readonly RequirementExtractionClientAnswer[] = [],
  language: ContentLanguage = 'english',
  options: RequirementExtractionOptions = {},
): Promise<RawExtractedRequirement[] | AdaptiveExtractedRequirement[]> {
  const adaptiveContext = options.adaptiveContext;
  const baseUserMessages = [
    clientRequest,
    ...(adaptiveContext === undefined
      ? []
      : [buildAdaptiveContextMessage(adaptiveContext)]),
    ...clientAnswers.map((answer) => formatClientAnswer(answer, language)),
  ];
  const systemInstructions =
    adaptiveContext !== undefined
      ? buildAdaptiveRequirementClarificationSystemPrompt(language)
      : clientAnswers.length === 0
        ? buildRequirementExtractionSystemPrompt(language)
        : buildRequirementClarificationSystemPrompt(language);
  const responseSchema =
    adaptiveContext === undefined
      ? requirementExtractionResponseSchema
      : adaptiveRequirementExtractionResponse;

  let repairFeedback: string | undefined;

  for (let attempt = 1; attempt <= MAX_EXTRACTION_ATTEMPTS; attempt += 1) {
    let response: unknown;
    try {
      response = await requestStructuredJsonCompletion({
        systemInstructions,
        userMessages:
          repairFeedback === undefined
            ? baseUserMessages
            : [...baseUserMessages, repairFeedback],
        responseSchema,
      });
    } catch (error) {
      const code =
        error instanceof StructuredCompletionError
          ? error.code
          : 'unexpected_completion_error';
      const parsingFailure =
        code === 'EMPTY_RESPONSE' || code === 'MALFORMED_RESPONSE';
      if (adaptiveContext !== undefined) {
        recordAdaptiveDiagnostic(
          parsingFailure
            ? 'structured_response_parsing'
            : 'provider_completion',
          'failed',
          {
            attempt,
            retrying: false,
            reason:
              parsingFailure && error instanceof StructuredCompletionError
                ? error.message
                : code,
          },
        );
      } else {
        recordExtractionDiagnostic(
          parsingFailure
            ? 'structured_response_parsing'
            : 'provider_completion',
          'failed',
          { attempt, retrying: false, reason: code },
        );
      }
      throw error;
    }

    if (adaptiveContext !== undefined) {
      recordAdaptiveDiagnostic('provider_completion', 'passed', { attempt });
      recordAdaptiveDiagnostic('structured_response_parsing', 'passed', {
        attempt,
      });
      const validation = validateAdaptiveResponse(
        response,
        clientRequest,
        adaptiveContext,
        clientAnswers,
      );
      if (validation.ok) {
        recordAdaptiveDiagnostic('response_schema_validation', 'passed', {
          attempt,
          recovered: attempt > 1,
          operationCount: validation.requirements.length,
        });
        recordAdaptiveDiagnostic('requirement_reference_validation', 'passed', {
          attempt,
          recovered: attempt > 1,
          operationCount: validation.requirements.length,
          targetCount: validation.targetCount,
          discoveredMissingDecisionCount:
            validation.discoveredMissingDecisionCount,
        });
        return validation.requirements;
      }

      const willRetry = attempt < MAX_EXTRACTION_ATTEMPTS;
      recordAdaptiveDiagnostic(validation.stage, 'failed', {
        reason: validation.reason,
        ...validation.details,
        attempt,
        retrying: willRetry,
      });
      if (!willRetry) {
        return malformedResponse();
      }
      repairFeedback = validation.feedback;
      continue;
    }

    recordExtractionDiagnostic('provider_completion', 'passed', { attempt });
    recordExtractionDiagnostic('structured_response_parsing', 'passed', {
      attempt,
    });
    const result = rawRequirementExtractionResponseSchema.safeParse(response);
    if (result.success) {
      recordExtractionDiagnostic('response_schema_validation', 'passed', {
        attempt,
        recovered: attempt > 1,
        requirementCount: result.data.requirements.length,
      });
      return result.data.requirements;
    }

    const paths = issuePaths(result.error.issues);
    const willRetry = attempt < MAX_EXTRACTION_ATTEMPTS;
    recordExtractionDiagnostic('response_schema_validation', 'failed', {
      attempt,
      retrying: willRetry,
      reason: 'raw_requirement_schema_invalid',
      issuePaths: paths,
    });
    if (!willRetry) {
      return malformedResponse();
    }

    const hints = inspectRawRequirementItems(response);
    repairFeedback = [
      `Previous JSON violated requirement schema rules (${paths.slice(0, 6).join(', ')}).`,
      ...hints,
      'Ensure requirements is non-empty and every item satisfies status/kind/basis/sourceQuotations/suggestedClarificationQuestion (with exactly 3 suggestedAnswers for unclear/missing) rules.',
    ].join(' ');
  }

  return malformedResponse();
}
