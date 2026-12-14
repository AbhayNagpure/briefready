import type { ErrorRequestHandler, RequestHandler, Response } from 'express';

import type { ApiErrorResponse } from '../contracts/http/errors.js';
import { StructuredCompletionError } from '../integrations/structured-completion.js';
import { InterviewTransitionError } from '../modules/briefs/interview.service.js';
import { AdaptiveContextValidationError } from '../modules/briefs/requirement-extraction.service.js';
import { StaleScopeProposalError } from '../modules/briefs/scope-negotiation.service.js';
import { StaleReadinessAssessmentError } from '../modules/briefs/readiness.service.js';

type ValidationDetails = NonNullable<ApiErrorResponse['error']['details']>;

export class RequestValidationError extends Error {
  readonly details: ValidationDetails;

  constructor(details: ValidationDetails) {
    super('The request body is invalid.');
    this.name = 'RequestValidationError';
    this.details = details;
  }
}

export class OriginNotAllowedError extends Error {
  constructor() {
    super('The request origin is not allowed.');
    this.name = 'OriginNotAllowedError';
  }
}

const hasStatus = (error: unknown, status: number): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'status' in error &&
  error.status === status;

const sendError = (
  response: Response,
  status: number,
  body: ApiErrorResponse,
): void => {
  response.status(status).json(body);
};

const providerFailure = (
  error: StructuredCompletionError,
): {
  status: number;
  code: ApiErrorResponse['error']['code'];
  message: string;
} => {
  switch (error.code) {
    case 'RATE_LIMIT_ERROR':
      return {
        status: 503,
        code: 'UPSTREAM_RATE_LIMITED',
        message: 'The AI service is busy. Please wait briefly and try again.',
      };
    case 'TIMEOUT_ERROR':
      return {
        status: 504,
        code: 'UPSTREAM_TIMEOUT',
        message: 'The AI service took too long to respond. Please try again.',
      };
    case 'PROVIDER_UNAVAILABLE':
      return {
        status: 503,
        code: 'UPSTREAM_UNAVAILABLE',
        message:
          'The AI service is temporarily unavailable. Please try again shortly.',
      };
    case 'EMPTY_RESPONSE':
    case 'MALFORMED_RESPONSE':
    case 'PROVIDER_ERROR':
      return {
        status: 502,
        code: 'UPSTREAM_UNAVAILABLE',
        message:
          'The AI service returned an unusable response. Please try again.',
      };
    case 'INEFFECTIVE_RESPONSE':
      return {
        status: 422,
        code: 'INTERVIEW_ANSWER_NOT_APPLIED',
        message:
          'We could not safely apply that answer to the current question. Add a little more detail and try again. Your brief is unchanged.',
      };
    case 'CONFIGURATION_ERROR':
    case 'INVALID_REQUEST':
    case 'AUTHENTICATION_ERROR':
    case 'PERMISSION_ERROR':
      return {
        status: 500,
        code: 'INTERNAL_SERVER_ERROR',
        message: 'The analysis service is temporarily unavailable.',
      };
  }
};

export const notFoundHandler: RequestHandler = (_request, response) => {
  sendError(response, 404, {
    error: {
      code: 'NOT_FOUND',
      message: 'The requested API route was not found.',
    },
  });
};

export const apiErrorHandler: ErrorRequestHandler = (
  error,
  _request,
  response,
  _next,
) => {
  // Express identifies error middleware by its four-argument signature.
  void _next;

  if (error instanceof RequestValidationError) {
    sendError(response, 400, {
      error: {
        code: 'VALIDATION_ERROR',
        message: error.message,
        details: error.details,
      },
    });
    return;
  }

  if (error instanceof AdaptiveContextValidationError) {
    sendError(response, 400, {
      error: {
        code: error.code,
        message: error.message,
        details: error.details.map(({ path, message }) => ({
          path: [...path],
          message,
        })),
      },
    });
    return;
  }

  if (error instanceof OriginNotAllowedError) {
    sendError(response, 403, {
      error: {
        code: 'ORIGIN_NOT_ALLOWED',
        message: error.message,
      },
    });
    return;
  }

  if (hasStatus(error, 413)) {
    sendError(response, 413, {
      error: {
        code: 'BAD_REQUEST',
        message: 'The request body is too large.',
      },
    });
    return;
  }

  if (error instanceof SyntaxError && hasStatus(error, 400)) {
    sendError(response, 400, {
      error: {
        code: 'BAD_REQUEST',
        message: 'The request body must contain valid JSON.',
      },
    });
    return;
  }

  if (error instanceof StructuredCompletionError) {
    const failure = providerFailure(error);
    if (error.retryAfterSeconds !== undefined) {
      response.setHeader('Retry-After', String(error.retryAfterSeconds));
    }
    sendError(response, failure.status, {
      error: {
        code: failure.code,
        message: failure.message,
      },
    });
    return;
  }

  if (error instanceof InterviewTransitionError) {
    sendError(response, 409, {
      error: {
        code: error.code,
        message:
          error.code === 'INTERVIEW_REVISION_CONFLICT'
            ? 'The interview revision no longer matches. Refresh and try again.'
            : 'That action is not allowed for the current interview state.',
      },
    });
    return;
  }

  if (error instanceof StaleScopeProposalError) {
    sendError(response, 409, {
      error: {
        code: 'SCOPE_PROPOSAL_STALE',
        message:
          'The project changed after these scope options were created. Create new options and try again.',
      },
    });
    return;
  }

  if (error instanceof StaleReadinessAssessmentError) {
    sendError(response, 409, {
      error: {
        code: 'READINESS_ASSESSMENT_STALE',
        message:
          'The project changed after this readiness check. Create a new assessment and try again.',
      },
    });
    return;
  }

  sendError(response, 500, {
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected server error occurred.',
    },
  });
};
