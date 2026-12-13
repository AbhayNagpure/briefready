import {
  analyzeRequestSchema,
  analyzeResponseSchema,
  MAX_REQUEST_LENGTH,
  type AnalyzeResponse,
} from '../../../api/src/contracts/http/analyze.js';
import type { ContentLanguage } from '../../../api/src/contracts/http/common.js';
import { TO_BE_CONFIRMED } from '../../../api/src/contracts/http/common.js';
import { apiErrorResponseSchema } from '../../../api/src/contracts/http/errors.js';
import {
  clarifyRequestSchema,
  clarifyResponseSchema,
  MAX_CLIENT_ANSWER_LENGTH,
  type ClarificationAnswer,
  type ClarifyRequest,
  type ClarifyResponse,
  type ClientAnswerRecord,
} from '../../../api/src/contracts/http/clarify.js';
import {
  interviewNextRequestSchema,
  interviewNextResponseSchema,
  type InterviewAction,
  type InterviewNextRequest,
  type InterviewNextResponse,
  type InterviewSnapshot,
} from '../../../api/src/contracts/http/interview.js';
import {
  scopeApprovalRequestSchema,
  scopeApprovalResponseSchema,
  scopeNegotiationForAnalysisSchema,
  scopeNegotiationRequestSchema,
  type ScopeApprovalRequest,
  type ScopeApprovalResponse,
  type ScopeNegotiation,
} from '../../../api/src/contracts/http/scope-negotiation.js';
import {
  readinessApprovalRequestSchema,
  readinessApprovalResponseSchema,
  readinessForAnalysisSchema,
  readinessRequestSchema,
  type ReadinessApprovalRequest,
  type ReadinessApprovalResponse,
  type ReadinessAssessment,
} from '../../../api/src/contracts/http/readiness.js';

export { MAX_CLIENT_ANSWER_LENGTH, MAX_REQUEST_LENGTH, TO_BE_CONFIRMED };
export type { AnalyzeResponse };
export type { ContentLanguage };
export type {
  ClarificationAnswer,
  ClarifyRequest,
  ClarifyResponse,
  ClientAnswerRecord,
};
export type {
  InterviewAction,
  InterviewNextRequest,
  InterviewNextResponse,
  InterviewSnapshot,
};
export type { ScopeApprovalRequest, ScopeApprovalResponse, ScopeNegotiation };
export type {
  ReadinessApprovalRequest,
  ReadinessApprovalResponse,
  ReadinessAssessment,
};
export type Requirement = AnalyzeResponse['requirements'][number];
export type ProjectBrief = AnalyzeResponse['brief'];
export type Deliverable = AnalyzeResponse['deliverables'][number];
export type ClarificationQuestion =
  AnalyzeResponse['clarificationQuestions'][number];

export type BriefsApiErrorKind =
  | 'invalid-request'
  | 'invalid-response'
  | 'network'
  | 'provider-rate-limit'
  | 'rate-limit'
  | 'revision-conflict'
  | 'request-too-long'
  | 'server'
  | 'stale-readiness'
  | 'stale-scope'
  | 'interview-answer'
  | 'interview-state'
  | 'timeout';

export class BriefsApiError extends Error {
  readonly kind: BriefsApiErrorKind;

  constructor(kind: BriefsApiErrorKind, message: string) {
    super(message);
    this.name = 'BriefsApiError';
    this.kind = kind;
  }
}

const configuredApiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim() ?? '';
const apiBaseUrl = configuredApiBaseUrl.replace(/\/+$/, '');

const requestTooLongError = (): BriefsApiError =>
  new BriefsApiError(
    'request-too-long',
    `Request must be ${MAX_REQUEST_LENGTH.toLocaleString('en-IN')} characters or fewer.`,
  );

const assertRequestLength = (request: string): void => {
  if (request.length > MAX_REQUEST_LENGTH) {
    throw requestTooLongError();
  }
};

const responseBody = async (response: Response): Promise<unknown> => {
  try {
    return await response.json();
  } catch {
    if (!response.ok) {
      return undefined;
    }

    throw new BriefsApiError(
      'invalid-response',
      'The server returned an unreadable response. Please try again.',
    );
  }
};

const errorForResponse = (
  response: Response,
  body: unknown,
  operation: 'analysis' | 'clarification' = 'analysis',
): BriefsApiError => {
  const apiError = apiErrorResponseSchema.safeParse(body);

  if (response.status === 429) {
    return new BriefsApiError(
      'rate-limit',
      operation === 'analysis'
        ? 'Too many analysis requests were sent. Please wait a moment and try again.'
        : 'Too many clarification requests were sent. Your draft and answers are unchanged; wait a moment and try again.',
    );
  }

  if (apiError.success) {
    if (apiError.data.error.code === 'UPSTREAM_RATE_LIMITED') {
      return new BriefsApiError(
        'provider-rate-limit',
        apiError.data.error.message,
      );
    }

    if (apiError.data.error.code === 'UPSTREAM_TIMEOUT') {
      return new BriefsApiError('timeout', apiError.data.error.message);
    }

    if (apiError.data.error.code === 'UPSTREAM_UNAVAILABLE') {
      return new BriefsApiError('server', apiError.data.error.message);
    }

    if (apiError.data.error.code === 'INTERVIEW_ANSWER_NOT_APPLIED') {
      return new BriefsApiError(
        'interview-answer',
        apiError.data.error.message,
      );
    }

    if (apiError.data.error.code === 'INTERVIEW_REVISION_CONFLICT') {
      return new BriefsApiError(
        'revision-conflict',
        apiError.data.error.message,
      );
    }

    if (apiError.data.error.code === 'INVALID_INTERVIEW_TRANSITION') {
      return new BriefsApiError('interview-state', apiError.data.error.message);
    }

    if (apiError.data.error.code === 'SCOPE_PROPOSAL_STALE') {
      return new BriefsApiError('stale-scope', apiError.data.error.message);
    }

    if (apiError.data.error.code === 'READINESS_ASSESSMENT_STALE') {
      return new BriefsApiError('stale-readiness', apiError.data.error.message);
    }
  }

  if (response.status >= 500) {
    return new BriefsApiError(
      'server',
      operation === 'analysis'
        ? 'The analysis service is temporarily unavailable. Your request is still here, so you can retry shortly.'
        : 'The clarification service is temporarily unavailable. Your draft and answers are unchanged.',
    );
  }

  if (apiError.success) {
    return new BriefsApiError(
      response.status >= 400 && response.status < 500
        ? 'invalid-request'
        : 'server',
      apiError.data.error.message,
    );
  }

  return new BriefsApiError(
    response.status >= 400 && response.status < 500
      ? 'invalid-request'
      : 'server',
    operation === 'analysis'
      ? 'The request could not be analyzed. Please try again.'
      : 'The clarification could not be applied. Your draft and answers are unchanged.',
  );
};

export const analyzeBrief = async (
  request: string,
  language: ContentLanguage,
  signal?: AbortSignal,
): Promise<AnalyzeResponse> => {
  assertRequestLength(request);

  const validatedRequest = analyzeRequestSchema.safeParse({
    request,
    language,
  });
  if (!validatedRequest.success) {
    throw new BriefsApiError('invalid-request', 'The request is invalid.');
  }

  let response: Response;

  try {
    response = await fetch(`${apiBaseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(validatedRequest.data),
      signal: signal ?? null,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }

    throw new BriefsApiError(
      'network',
      'BriefReady could not reach the server. Check your connection and try again.',
    );
  }

  const body = await responseBody(response);

  if (!response.ok) {
    throw errorForResponse(response, body);
  }

  const result = analyzeResponseSchema.safeParse(body);

  if (!result.success) {
    throw new BriefsApiError(
      'invalid-response',
      'The server returned an unexpected response. Your request has not been changed.',
    );
  }

  return result.data;
};

export const clarifyBrief = async (
  request: ClarifyRequest,
  signal?: AbortSignal,
): Promise<ClarifyResponse> => {
  assertRequestLength(request.originalRequest);

  const validatedRequest = clarifyRequestSchema.safeParse(request);
  if (!validatedRequest.success) {
    throw new BriefsApiError(
      'invalid-request',
      'The clarification request is invalid.',
    );
  }

  let response: Response;

  try {
    response = await fetch(`${apiBaseUrl}/api/briefs/clarify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(validatedRequest.data),
      signal: signal ?? null,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }

    throw new BriefsApiError(
      'network',
      'BriefReady could not reach the server. Your draft and answers are unchanged.',
    );
  }

  const body = await responseBody(response);

  if (!response.ok) {
    throw errorForResponse(response, body, 'clarification');
  }

  const result = clarifyResponseSchema.safeParse(body);

  if (!result.success) {
    throw new BriefsApiError(
      'invalid-response',
      'The server returned an unexpected clarification response. Your draft and answers are unchanged.',
    );
  }

  return result.data;
};

export const advanceInterview = async (
  request: InterviewNextRequest,
  signal?: AbortSignal,
): Promise<InterviewNextResponse> => {
  const validatedRequest = interviewNextRequestSchema.safeParse(request);
  if (!validatedRequest.success) {
    throw new BriefsApiError(
      'invalid-request',
      'The interview request is invalid.',
    );
  }

  let response: Response;

  try {
    response = await fetch(`${apiBaseUrl}/api/briefs/interview/next`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(validatedRequest.data),
      signal: signal ?? null,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }

    throw new BriefsApiError(
      'network',
      'BriefReady could not reach the server. Your interview is unchanged.',
    );
  }

  const body = await responseBody(response);
  if (!response.ok) {
    throw errorForResponse(response, body, 'clarification');
  }

  const result = interviewNextResponseSchema.safeParse(body);
  if (!result.success) {
    throw new BriefsApiError(
      'invalid-response',
      'The server returned an unexpected interview response. Your interview is unchanged.',
    );
  }

  return result.data;
};

export const negotiateScope = async (
  analysis: AnalyzeResponse,
  signal?: AbortSignal,
): Promise<ScopeNegotiation> => {
  const validatedRequest = scopeNegotiationRequestSchema.safeParse({
    analysis,
  });
  if (!validatedRequest.success) {
    throw new BriefsApiError(
      'invalid-request',
      'The scope request is invalid.',
    );
  }

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/api/briefs/negotiate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(validatedRequest.data),
      signal: signal ?? null,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }

    throw new BriefsApiError(
      'network',
      'BriefReady could not reach the server. Your brief is unchanged.',
    );
  }

  const body = await responseBody(response);
  if (!response.ok) {
    throw errorForResponse(response, body);
  }

  const result = scopeNegotiationForAnalysisSchema.safeParse({
    analysis,
    negotiation: body,
  });
  if (!result.success) {
    throw new BriefsApiError(
      'invalid-response',
      'The server returned invalid scope options. Your brief is unchanged.',
    );
  }

  return result.data.negotiation;
};

export const applyScopeProposal = async (
  request: ScopeApprovalRequest,
  signal?: AbortSignal,
): Promise<ScopeApprovalResponse> => {
  const validatedRequest = scopeApprovalRequestSchema.safeParse(request);
  if (!validatedRequest.success) {
    throw new BriefsApiError(
      'invalid-request',
      'The selected scope option is invalid.',
    );
  }

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/api/briefs/negotiate/apply`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(validatedRequest.data),
      signal: signal ?? null,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }

    throw new BriefsApiError(
      'network',
      'BriefReady could not reach the server. Your brief is unchanged.',
    );
  }

  const body = await responseBody(response);
  if (!response.ok) {
    throw errorForResponse(response, body, 'clarification');
  }

  const result = scopeApprovalResponseSchema.safeParse(body);
  if (!result.success) {
    throw new BriefsApiError(
      'invalid-response',
      'The server returned an invalid scope update. Your brief is unchanged.',
    );
  }

  return result.data;
};

export const assessProjectReadiness = async (
  analysis: AnalyzeResponse,
  signal?: AbortSignal,
): Promise<ReadinessAssessment> => {
  const validatedRequest = readinessRequestSchema.safeParse({ analysis });
  if (!validatedRequest.success) {
    throw new BriefsApiError(
      'invalid-request',
      'The readiness request is invalid.',
    );
  }

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/api/briefs/readiness`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(validatedRequest.data),
      signal: signal ?? null,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }

    throw new BriefsApiError(
      'network',
      'BriefReady could not reach the server. Your readiness draft is unchanged.',
    );
  }

  const body = await responseBody(response);
  if (!response.ok) {
    throw errorForResponse(response, body);
  }

  const result = readinessForAnalysisSchema.safeParse({
    analysis,
    assessment: body,
  });
  if (!result.success) {
    throw new BriefsApiError(
      'invalid-response',
      'The server returned an invalid readiness assessment. Your draft is unchanged.',
    );
  }

  return result.data.assessment;
};

export const approveAcceptanceCriteria = async (
  request: ReadinessApprovalRequest,
  signal?: AbortSignal,
): Promise<ReadinessApprovalResponse> => {
  const validatedRequest = readinessApprovalRequestSchema.safeParse(request);
  if (!validatedRequest.success) {
    throw new BriefsApiError(
      'invalid-request',
      'The acceptance criteria are invalid.',
    );
  }

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/api/briefs/readiness/approve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(validatedRequest.data),
      signal: signal ?? null,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }

    throw new BriefsApiError(
      'network',
      'BriefReady could not reach the server. Your criteria are unchanged.',
    );
  }

  const body = await responseBody(response);
  if (!response.ok) {
    throw errorForResponse(response, body, 'clarification');
  }

  const result = readinessApprovalResponseSchema.safeParse(body);
  if (!result.success) {
    throw new BriefsApiError(
      'invalid-response',
      'The server returned an invalid readiness update. Your criteria are unchanged.',
    );
  }

  return result.data;
};
