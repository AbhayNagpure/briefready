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

const requirementExtractionResponseSchema = {
  name: 'briefready_requirement_extraction',
  schema: rawRequirementExtractionJsonSchema,
};

const adaptiveRequirementExtractionResponse = {
  name: 'briefready_adaptive_requirement_extraction',
  schema: adaptiveRequirementExtractionJsonSchema,
};

const MAX_CONTEXT_TEXT_LENGTH = 600;
const MAX_ADAPTIVE_CONTEXT_MESSAGE_LENGTH = 48_000;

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

const compactText = (value: string): string =>
  value.length <= MAX_CONTEXT_TEXT_LENGTH
    ? value
    : `${value.slice(0, MAX_CONTEXT_TEXT_LENGTH)}…`;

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
  const serializedContext = JSON.stringify({
    active: {
      requirementId: context.activeRequirementId,
      questionId: context.activeQuestionId,
      authorizedRequirementIds: context.activeQuestionRequirementIds,
    },
    requirements: prioritizeById(
      context.requirements,
      context.activeRequirementId,
    ).map(({ id, category, status, value }) => ({
      id,
      category,
      status,
      value: compactText(value),
    })),
    previousAnswers: context.answerHistory.map(
      ({ id, questionId, question, answer }) => ({
        id,
        questionId,
        question: compactText(question),
        answer: compactText(answer),
      }),
    ),
    remainingDecisions: prioritizeById(
      context.remainingQuestions,
      context.activeQuestionId,
    ).map(({ id, question, priority, requirementIds }) => ({
      id,
      question: compactText(question),
      priority,
      requirementIds,
    })),
    skippedQuestions: context.skippedQuestions.map(
      ({ requirementId, questionKey }) => ({
        requirementId,
        question: compactText(questionKey),
      }),
    ),
  });
  const message = `Adaptive interview context (requirement and question summaries are not evidence; previousAnswers require an explicit source ID and exact quotation):\n${serializedContext}`;

  if (message.length > MAX_ADAPTIVE_CONTEXT_MESSAGE_LENGTH) {
    throw new StructuredCompletionError(
      'INVALID_REQUEST',
      'Adaptive interview context exceeds the supported size',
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

const rejectAdaptiveResponse = (
  stage: 'response_schema_validation' | 'requirement_reference_validation',
  reason: string,
  details: Readonly<Record<string, number | string | readonly string[]>> = {},
): never => {
  recordAdaptiveDiagnostic(stage, 'failed', { reason, ...details });
  return malformedResponse();
};

const issuePaths = (
  issues: readonly { path: PropertyKey[]; code: string }[],
): string[] =>
  issues.map(
    ({ path, code }) => `${path.map(String).join('.') || '<root>'}:${code}`,
  );

const validateAdaptiveReferences = (
  requirements: readonly AdaptiveExtractedRequirement[],
  context: AdaptiveExtractionContext,
  currentAnswers: readonly RequirementExtractionClientAnswer[],
): void => {
  const requirementsById = new Map(
    context.requirements.map((requirement) => [requirement.id, requirement]),
  );
  const activeTargets = new Set(context.activeQuestionRequirementIds);
  const currentAnswerIds = new Set(
    currentAnswers.flatMap(({ id }) => (id === undefined ? [] : [id])),
  );
  const knownAnswerIds = new Set([
    ...context.answerHistory.map(({ id }) => id),
    ...currentAnswerIds,
  ]);
  let discoveredMissingDecisions = 0;
  const targetedRequirementIds = new Set<string>();

  for (const requirement of requirements) {
    const target =
      requirement.targetRequirementId === null
        ? undefined
        : requirementsById.get(requirement.targetRequirementId);
    if (requirement.targetRequirementId !== null && target === undefined) {
      rejectAdaptiveResponse(
        'requirement_reference_validation',
        'unknown_target_requirement',
      );
    }
    if (target !== undefined && target.category !== requirement.category) {
      rejectAdaptiveResponse(
        'requirement_reference_validation',
        'target_category_mismatch',
      );
    }
    if (requirement.operation === 'resolve' && target?.status === 'confirmed') {
      rejectAdaptiveResponse(
        'requirement_reference_validation',
        'resolve_target_already_confirmed',
      );
    }
    if (
      requirement.operation === 'resolve' &&
      !activeTargets.has(requirement.targetRequirementId ?? '')
    ) {
      rejectAdaptiveResponse(
        'requirement_reference_validation',
        'resolve_target_outside_active_question',
      );
    }

    if (requirement.targetRequirementId !== null) {
      if (targetedRequirementIds.has(requirement.targetRequirementId)) {
        rejectAdaptiveResponse(
          'requirement_reference_validation',
          'duplicate_target_operation',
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
      rejectAdaptiveResponse(
        'requirement_reference_validation',
        'unknown_client_answer_reference',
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
      rejectAdaptiveResponse(
        'requirement_reference_validation',
        'missing_current_answer_evidence',
      );
    }

    if (
      requirement.operation === 'discover' &&
      requirement.status === 'missing'
    ) {
      discoveredMissingDecisions += 1;
      if (discoveredMissingDecisions > 3) {
        rejectAdaptiveResponse(
          'requirement_reference_validation',
          'too_many_discovered_missing_decisions',
          { count: discoveredMissingDecisions },
        );
      }
    }
  }

  recordAdaptiveDiagnostic('requirement_reference_validation', 'passed', {
    operationCount: requirements.length,
    targetCount: targetedRequirementIds.size,
    discoveredMissingDecisionCount: discoveredMissingDecisions,
  });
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
  const userMessages = [
    clientRequest,
    ...(adaptiveContext === undefined
      ? []
      : [buildAdaptiveContextMessage(adaptiveContext)]),
    ...clientAnswers.map((answer) => formatClientAnswer(answer, language)),
  ];
  let response: unknown;
  try {
    response = await requestStructuredJsonCompletion({
      systemInstructions:
        adaptiveContext !== undefined
          ? buildAdaptiveRequirementClarificationSystemPrompt(language)
          : clientAnswers.length === 0
            ? buildRequirementExtractionSystemPrompt(language)
            : buildRequirementClarificationSystemPrompt(language),
      userMessages,
      responseSchema:
        adaptiveContext === undefined
          ? requirementExtractionResponseSchema
          : adaptiveRequirementExtractionResponse,
    });
  } catch (error) {
    if (adaptiveContext !== undefined) {
      const code =
        error instanceof StructuredCompletionError
          ? error.code
          : 'unexpected_completion_error';
      const parsingFailure =
        code === 'EMPTY_RESPONSE' || code === 'MALFORMED_RESPONSE';
      recordAdaptiveDiagnostic(
        parsingFailure ? 'structured_response_parsing' : 'provider_completion',
        'failed',
        {
          reason:
            parsingFailure && error instanceof StructuredCompletionError
              ? error.message
              : code,
        },
      );
    }
    throw error;
  }

  if (adaptiveContext !== undefined) {
    recordAdaptiveDiagnostic('provider_completion', 'passed');
    recordAdaptiveDiagnostic('structured_response_parsing', 'passed');
    const result =
      adaptiveRequirementExtractionResponseSchema.safeParse(response);
    if (!result.success) {
      return rejectAdaptiveResponse(
        'response_schema_validation',
        'adaptive_response_schema_invalid',
        { issuePaths: issuePaths(result.error.issues) },
      );
    }
    recordAdaptiveDiagnostic('response_schema_validation', 'passed', {
      operationCount: result.data.requirements.length,
    });
    validateAdaptiveReferences(
      result.data.requirements,
      adaptiveContext,
      clientAnswers,
    );
    return result.data.requirements;
  }

  const result = rawRequirementExtractionResponseSchema.safeParse(response);
  if (!result.success) {
    return malformedResponse();
  }
  return result.data.requirements;
}
