import type { ErrorRequestHandler, RequestHandler, Response } from 'express';

import type { ApiErrorResponse } from '../contracts/http/errors.js';
import { GroqIntegrationError } from '../integrations/groq.js';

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

const providerStatus = (error: GroqIntegrationError): number => {
  switch (error.code) {
    case 'RATE_LIMIT_ERROR':
    case 'TIMEOUT_ERROR':
    case 'PROVIDER_UNAVAILABLE':
      return 503;
    case 'EMPTY_RESPONSE':
    case 'MALFORMED_RESPONSE':
    case 'PROVIDER_ERROR':
      return 502;
    case 'CONFIGURATION_ERROR':
    case 'INVALID_REQUEST':
    case 'AUTHENTICATION_ERROR':
    case 'PERMISSION_ERROR':
      return 500;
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

  if (error instanceof GroqIntegrationError) {
    sendError(response, providerStatus(error), {
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'The analysis service is temporarily unavailable.',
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
