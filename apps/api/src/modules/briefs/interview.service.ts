import type { AnalyzeResponse } from '../../contracts/http/analyze.js';
import type { ClarificationQuestion } from '../../contracts/http/brief.js';
import {
  clarifyResponseSchema,
  MAX_CLARIFICATION_HISTORY,
  type ClarifyResponse,
  type ClientAnswerRecord,
} from '../../contracts/http/clarify.js';
import type { ApiErrorCode } from '../../contracts/http/errors.js';
import {
  DEFAULT_INTERVIEW_QUESTION_TURN_LIMIT,
  interviewNextRequestSchema,
  interviewNextResponseSchema,
  MAX_INTERVIEW_QUESTION_ACTIVATIONS,
  type InterviewAction,
  type InterviewNextRequest,
  type InterviewNextResponse,
  type InterviewSnapshot,
} from '../../contracts/http/interview.js';
import { clarifyBrief } from './clarification.service.js';
import { recordAdaptiveDiagnostic } from './adaptive-interview.diagnostics.js';

export type InterviewTransitionErrorCode = Extract<
  ApiErrorCode,
  'INVALID_INTERVIEW_TRANSITION' | 'INTERVIEW_REVISION_CONFLICT'
>;

export class InterviewTransitionError extends Error {
  readonly code: InterviewTransitionErrorCode;

  constructor(code: InterviewTransitionErrorCode, message: string) {
    super(message);
    this.name = 'InterviewTransitionError';
    this.code = code;
  }
}

export type InterviewTransitionOptions = {
  clarificationResult?: ClarifyResponse;
  questionActivationLimit?: number;
};

export type InterviewAdvanceOptions = Pick<
  InterviewTransitionOptions,
  'questionActivationLimit'
>;

type QuestionSelection = {
  questionId: string;
  requirementId: string;
};

type QuestionActivationOptions = {
  includeSkipped?: boolean;
  rejectWhenUnavailable?: boolean;
};

type AnswerAction = Extract<InterviewAction, { type: 'answer' }>;
type ExistingInterviewAction = Exclude<InterviewAction, { type: 'start' }>;

const MAX_QUESTION_ACTIVATIONS_PER_REQUIREMENT = 3;

const priorityRank: Record<ClarificationQuestion['priority'], number> = {
  high: 0,
  medium: 1,
  low: 2,
};

const invalidTransition = (message: string): never => {
  throw new InterviewTransitionError('INVALID_INTERVIEW_TRANSITION', message);
};

const validateActivationLimit = (limit: number): number => {
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > MAX_INTERVIEW_QUESTION_ACTIVATIONS
  ) {
    throw new RangeError(
      `Question activation limit must be between 1 and ${MAX_INTERVIEW_QUESTION_ACTIVATIONS}.`,
    );
  }

  return limit;
};

const nextRevision = (revision: number): number => {
  if (revision === Number.MAX_SAFE_INTEGER) {
    throw new InterviewTransitionError(
      'INTERVIEW_REVISION_CONFLICT',
      'The interview revision cannot be advanced safely.',
    );
  }

  return revision + 1;
};

const normalizeQuestionText = (text: string): string => {
  const normalized = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

  return normalized.length > 0 ? normalized : text.trim().toLowerCase();
};

const effectiveSkippedRequirementIds = (
  snapshot: InterviewSnapshot,
): ReadonlySet<string> => {
  const latestActivationByRequirement = new Map<string, number>();
  snapshot.askedDecisions.forEach(({ requirementId, askedAtRevision }) => {
    const latestRevision = latestActivationByRequirement.get(requirementId);
    if (latestRevision === undefined || askedAtRevision > latestRevision) {
      latestActivationByRequirement.set(requirementId, askedAtRevision);
    }
  });

  return new Set(
    snapshot.skippedDecisions.flatMap(({ requirementId, askedAtRevision }) =>
      latestActivationByRequirement.get(requirementId) === askedAtRevision
        ? [requirementId]
        : [],
    ),
  );
};

const selectQuestion = (
  analysis: AnalyzeResponse,
  snapshot: InterviewSnapshot,
  includeSkipped = false,
): QuestionSelection | undefined => {
  const unresolvedRequirementIds = new Set(
    analysis.requirements.flatMap((requirement) =>
      requirement.status === 'confirmed' ? [] : [requirement.id],
    ),
  );
  const skippedRequirementIds = effectiveSkippedRequirementIds(snapshot);
  const activationCountByRequirement = new Map<string, number>();
  snapshot.askedDecisions.forEach(({ requirementId }) => {
    activationCountByRequirement.set(
      requirementId,
      (activationCountByRequirement.get(requirementId) ?? 0) + 1,
    );
  });
  const answeredQuestionTexts = new Set(
    snapshot.answerHistory.map(({ question }) =>
      normalizeQuestionText(question),
    ),
  );
  const skippedQuestionTexts = new Set(
    snapshot.skippedDecisions.map(({ questionKey }) => questionKey),
  );
  const orderedQuestions = analysis.clarificationQuestions
    .map((question, index) => ({ question, index }))
    .sort(
      (left, right) =>
        priorityRank[left.question.priority] -
          priorityRank[right.question.priority] || left.index - right.index,
    );

  for (const { question } of orderedQuestions) {
    const normalizedText = normalizeQuestionText(question.question);
    if (
      answeredQuestionTexts.has(normalizedText) ||
      (!includeSkipped && skippedQuestionTexts.has(normalizedText))
    ) {
      continue;
    }

    const requirementId = question.requirementIds.find(
      (id) =>
        unresolvedRequirementIds.has(id) &&
        (includeSkipped || !skippedRequirementIds.has(id)) &&
        (activationCountByRequirement.get(id) ?? 0) <
          MAX_QUESTION_ACTIVATIONS_PER_REQUIREMENT,
    );
    if (requirementId !== undefined) {
      return { questionId: question.id, requirementId };
    }
  }

  return undefined;
};

const reviewingSnapshot = (
  snapshot: InterviewSnapshot,
  revision: number,
): InterviewSnapshot => ({
  ...snapshot,
  phase: 'reviewing',
  revision,
  activeRequirementId: null,
  activeQuestionId: null,
});

const activateNextQuestion = (
  analysis: AnalyzeResponse,
  snapshot: InterviewSnapshot,
  revision: number,
  activationLimit: number,
  {
    includeSkipped = false,
    rejectWhenUnavailable = false,
  }: QuestionActivationOptions = {},
): InterviewSnapshot => {
  if (snapshot.askedDecisions.length >= activationLimit) {
    if (rejectWhenUnavailable) {
      return invalidTransition(
        'The question activation limit has been reached.',
      );
    }
    return reviewingSnapshot(snapshot, revision);
  }

  const selection = selectQuestion(analysis, snapshot, includeSkipped);
  if (selection === undefined) {
    if (rejectWhenUnavailable) {
      return invalidTransition('There is no eligible question to resume.');
    }
    return reviewingSnapshot(snapshot, revision);
  }

  return {
    ...snapshot,
    phase: 'asking',
    revision,
    activeRequirementId: selection.requirementId,
    activeQuestionId: selection.questionId,
    askedDecisions: [
      ...snapshot.askedDecisions,
      {
        requirementId: selection.requirementId,
        askedAtRevision: revision,
      },
    ],
  };
};

const sameAnswerRecord = (
  left: ClientAnswerRecord,
  right: ClientAnswerRecord,
): boolean =>
  left.id === right.id &&
  left.questionId === right.questionId &&
  left.question === right.question &&
  left.answer === right.answer;

const validationIssuePaths = (
  issues: readonly { path: PropertyKey[]; code: string }[],
): string[] =>
  issues.map(
    ({ path, code }) => `${path.map(String).join('.') || '<root>'}:${code}`,
  );

const validatedClarificationResult = (
  previousAnalysis: AnalyzeResponse,
  snapshot: InterviewSnapshot,
  action: AnswerAction,
  result: ClarifyResponse | undefined,
): ClarifyResponse => {
  const parsedResult = clarifyResponseSchema.safeParse(result);
  if (!parsedResult.success) {
    recordAdaptiveDiagnostic('fsm_transition_validation', 'failed', {
      reason: 'clarification_result_schema_invalid',
      issuePaths: validationIssuePaths(parsedResult.error.issues),
    });
    return invalidTransition(
      'The answer transition requires a valid clarification result.',
    );
  }

  if (
    parsedResult.data.analysis.originalRequest !==
      previousAnalysis.originalRequest ||
    parsedResult.data.analysis.language !== previousAnalysis.language
  ) {
    recordAdaptiveDiagnostic('fsm_transition_validation', 'failed', {
      reason: 'clarification_request_or_language_changed',
    });
    return invalidTransition(
      'The clarification result must preserve the interview request and language.',
    );
  }

  const previousHistory = snapshot.answerHistory;
  const updatedHistory = parsedResult.data.answerHistory;
  if (updatedHistory.length !== previousHistory.length + 1) {
    recordAdaptiveDiagnostic('fsm_transition_validation', 'failed', {
      reason: 'answer_history_append_count_invalid',
      previousHistoryCount: previousHistory.length,
      updatedHistoryCount: updatedHistory.length,
    });
    return invalidTransition(
      'An answer transition must append exactly one answer record.',
    );
  }

  const previousHistoryChanged = previousHistory.some(
    (answer, index) =>
      updatedHistory[index] === undefined ||
      !sameAnswerRecord(answer, updatedHistory[index]),
  );
  const appendedAnswer = updatedHistory.at(-1);
  if (
    previousHistoryChanged ||
    appendedAnswer === undefined ||
    appendedAnswer.questionId !== action.response.questionId ||
    appendedAnswer.question !== action.response.question ||
    appendedAnswer.answer !== action.response.answer
  ) {
    recordAdaptiveDiagnostic('fsm_transition_validation', 'failed', {
      reason: previousHistoryChanged
        ? 'previous_answer_history_changed'
        : 'appended_answer_does_not_match_action',
    });
    return invalidTransition(
      'The clarification result does not match the submitted answer.',
    );
  }

  return parsedResult.data;
};

const transitionFromStart = (
  analysis: AnalyzeResponse,
  answerHistory: InterviewSnapshot['answerHistory'],
  revision: number,
  activationLimit: number,
): InterviewNextResponse => {
  const initialSnapshot: InterviewSnapshot = {
    phase: 'reviewing',
    revision,
    activeRequirementId: null,
    activeQuestionId: null,
    askedDecisions: [],
    skippedDecisions: [],
    answerHistory,
  };

  return {
    analysis,
    snapshot: activateNextQuestion(
      analysis,
      initialSnapshot,
      revision,
      activationLimit,
    ),
  };
};

const transitionFromAnswer = (
  previousAnalysis: AnalyzeResponse,
  snapshot: InterviewSnapshot,
  action: AnswerAction,
  revision: number,
  activationLimit: number,
  clarificationResult: ClarifyResponse | undefined,
): InterviewNextResponse => {
  const result = validatedClarificationResult(
    previousAnalysis,
    snapshot,
    action,
    clarificationResult,
  );
  const updatedSnapshot = {
    ...snapshot,
    answerHistory: result.answerHistory,
  };

  return {
    analysis: result.analysis,
    snapshot: activateNextQuestion(
      result.analysis,
      updatedSnapshot,
      revision,
      activationLimit,
    ),
  };
};

const transitionFromSkip = (
  analysis: AnalyzeResponse,
  snapshot: InterviewSnapshot,
  action: Extract<InterviewNextRequest['action'], { type: 'skip' }>,
  revision: number,
  activationLimit: number,
): InterviewNextResponse => {
  if (
    snapshot.skippedDecisions.some(
      ({ askedAtRevision }) => askedAtRevision === snapshot.revision,
    )
  ) {
    return invalidTransition('The active question has already been skipped.');
  }

  const skippedSnapshot: InterviewSnapshot = {
    ...snapshot,
    skippedDecisions: [
      ...snapshot.skippedDecisions,
      {
        requirementId: action.requirementId,
        askedAtRevision: snapshot.revision,
        questionKey: normalizeQuestionText(action.response.question),
      },
    ],
  };

  return {
    analysis,
    snapshot: activateNextQuestion(
      analysis,
      skippedSnapshot,
      revision,
      activationLimit,
    ),
  };
};

const transitionExistingInterview = (
  previousAnalysis: AnalyzeResponse,
  snapshot: InterviewSnapshot,
  action: ExistingInterviewAction,
  revision: number,
  activationLimit: number,
  clarificationResult: ClarifyResponse | undefined,
): InterviewNextResponse => {
  switch (action.type) {
    case 'answer':
      return transitionFromAnswer(
        previousAnalysis,
        snapshot,
        action,
        revision,
        activationLimit,
        clarificationResult,
      );
    case 'skip':
      return transitionFromSkip(
        previousAnalysis,
        snapshot,
        action,
        revision,
        activationLimit,
      );
    case 'finish':
      return {
        analysis: previousAnalysis,
        snapshot: reviewingSnapshot(snapshot, revision),
      };
    case 'resume':
      return {
        analysis: previousAnalysis,
        snapshot: activateNextQuestion(
          previousAnalysis,
          snapshot,
          revision,
          activationLimit,
          { includeSkipped: true, rejectWhenUnavailable: true },
        ),
      };
    case 'accept':
      return {
        analysis: previousAnalysis,
        snapshot: {
          ...snapshot,
          phase: 'complete',
          revision,
          activeRequirementId: null,
          activeQuestionId: null,
        },
      };
  }
};

const parseRequest = (request: InterviewNextRequest): InterviewNextRequest => {
  const parsed = interviewNextRequestSchema.safeParse(request);
  if (parsed.success) {
    return parsed.data;
  }

  const revisionConflict = parsed.error.issues.some(
    ({ path }) => path[0] === 'expectedRevision',
  );
  recordAdaptiveDiagnostic('fsm_transition_validation', 'failed', {
    reason: revisionConflict
      ? 'request_revision_conflict'
      : 'interview_request_schema_invalid',
    issuePaths: validationIssuePaths(parsed.error.issues),
  });
  throw new InterviewTransitionError(
    revisionConflict
      ? 'INTERVIEW_REVISION_CONFLICT'
      : 'INVALID_INTERVIEW_TRANSITION',
    revisionConflict
      ? 'The expected revision does not match the interview snapshot.'
      : 'The interview action is not valid for the current state.',
  );
};

const parseResult = (result: InterviewNextResponse): InterviewNextResponse => {
  const parsed = interviewNextResponseSchema.safeParse(result);
  if (!parsed.success) {
    recordAdaptiveDiagnostic('fsm_transition_validation', 'failed', {
      reason: 'transition_result_schema_invalid',
      issuePaths: validationIssuePaths(parsed.error.issues),
    });
    return invalidTransition(
      'The interview transition produced invalid state.',
    );
  }

  recordAdaptiveDiagnostic('fsm_transition_validation', 'passed', {
    revision: parsed.data.snapshot.revision,
    phase: parsed.data.snapshot.phase,
    activationCount: parsed.data.snapshot.askedDecisions.length,
    answerHistoryCount: parsed.data.snapshot.answerHistory.length,
  });
  return parsed.data;
};

const transitionValidatedInterview = (
  request: InterviewNextRequest,
  activationLimit: number,
  clarificationResult?: ClarifyResponse,
  validatedRevision?: number,
): InterviewNextResponse => {
  if (request.action.type !== 'answer' && clarificationResult !== undefined) {
    return invalidTransition(
      'A clarification result is only valid for an answer action.',
    );
  }

  const revision =
    validatedRevision ?? nextRevision(request.snapshot?.revision ?? 0);
  let result: InterviewNextResponse;
  if (request.action.type === 'start') {
    result = transitionFromStart(
      request.previousAnalysis,
      request.action.answerHistory,
      revision,
      activationLimit,
    );
  } else {
    if (request.snapshot === null) {
      return invalidTransition('The interview must be initialized first.');
    }
    result = transitionExistingInterview(
      request.previousAnalysis,
      request.snapshot,
      request.action,
      revision,
      activationLimit,
      clarificationResult,
    );
  }

  return parseResult(result);
};

export const transitionInterview = (
  input: InterviewNextRequest,
  options: InterviewTransitionOptions = {},
): InterviewNextResponse => {
  const request = parseRequest(input);
  const activationLimit = validateActivationLimit(
    options.questionActivationLimit ?? DEFAULT_INTERVIEW_QUESTION_TURN_LIMIT,
  );

  return transitionValidatedInterview(
    request,
    activationLimit,
    options.clarificationResult,
  );
};

export const advanceInterview = async (
  input: InterviewNextRequest,
  options: InterviewAdvanceOptions = {},
): Promise<InterviewNextResponse> => {
  const request = parseRequest(input);
  const activationLimit = validateActivationLimit(
    options.questionActivationLimit ?? DEFAULT_INTERVIEW_QUESTION_TURN_LIMIT,
  );

  if (request.action.type !== 'answer') {
    return transitionValidatedInterview(request, activationLimit);
  }
  if (request.snapshot === null) {
    return invalidTransition('The interview must be initialized first.');
  }
  if (request.snapshot.answerHistory.length >= MAX_CLARIFICATION_HISTORY) {
    recordAdaptiveDiagnostic('fsm_transition_validation', 'failed', {
      reason: 'answer_history_limit_reached_before_inference',
      answerHistoryCount: request.snapshot.answerHistory.length,
    });
    return invalidTransition(
      'The clarification answer history limit has been reached.',
    );
  }

  const revision = nextRevision(request.snapshot.revision);
  const activeQuestion = request.previousAnalysis.clarificationQuestions.find(
    ({ id }) => id === request.snapshot?.activeQuestionId,
  );
  if (
    activeQuestion === undefined ||
    request.snapshot.activeRequirementId === null ||
    request.snapshot.activeQuestionId === null
  ) {
    recordAdaptiveDiagnostic('fsm_transition_validation', 'failed', {
      reason: 'active_question_unavailable_before_inference',
    });
    return invalidTransition('The active interview question is not available.');
  }

  const clarificationResult = await clarifyBrief(
    {
      language: request.previousAnalysis.language,
      originalRequest: request.previousAnalysis.originalRequest,
      previousAnalysis: request.previousAnalysis,
      previousAnswers: request.snapshot.answerHistory,
      answers: [request.action.response],
    },
    {
      adaptiveContext: {
        requirements: request.previousAnalysis.requirements,
        answerHistory: request.snapshot.answerHistory,
        remainingQuestions: request.previousAnalysis.clarificationQuestions,
        skippedQuestions: request.snapshot.skippedDecisions.map(
          ({ requirementId, questionKey }) => ({ requirementId, questionKey }),
        ),
        activeRequirementId: request.snapshot.activeRequirementId,
        activeQuestionId: request.snapshot.activeQuestionId,
        activeQuestionRequirementIds: activeQuestion.requirementIds,
      },
    },
  );

  return transitionValidatedInterview(
    request,
    activationLimit,
    clarificationResult,
    revision,
  );
};
