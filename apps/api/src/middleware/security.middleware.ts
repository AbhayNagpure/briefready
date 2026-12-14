import cors from 'cors';
import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';

import type { ApiErrorResponse } from '../contracts/http/errors.js';
import type { ServerEnvironment } from '../config/env.js';
import { OriginNotAllowedError } from './api-error.middleware.js';

export const createHttpSecurityMiddleware = (
  nodeEnvironment: ServerEnvironment['nodeEnvironment'],
): RequestHandler =>
  helmet({
    // This process serves JSON only; the frontend owns its document CSP.
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    ...(nodeEnvironment === 'production'
      ? {}
      : { strictTransportSecurity: false }),
  });

export const createCorsMiddleware = (
  allowedOrigins: readonly string[],
): RequestHandler => {
  const allowedOriginSet = new Set(allowedOrigins);

  return cors({
    origin(origin, callback) {
      if (origin === undefined || allowedOriginSet.has(origin)) {
        callback(null, true);
        return;
      }

      callback(new OriginNotAllowedError());
    },
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type'],
    maxAge: 600,
  });
};

type RateLimitedOperation =
  'analysis' | 'clarification' | 'interview' | 'negotiation' | 'readiness';

const rateLimitMessages: Record<RateLimitedOperation, string> = {
  analysis: 'Too many analysis requests. Please wait before trying again.',
  clarification:
    'Too many clarification requests. Please wait before trying again.',
  interview: 'Too many interview requests. Please wait before trying again.',
  negotiation:
    'Too many scope negotiation requests. Please wait before trying again.',
  readiness: 'Too many readiness requests. Please wait before trying again.',
};

const rateLimitResponse = (
  operation: RateLimitedOperation,
): ApiErrorResponse => ({
  error: {
    code: 'RATE_LIMITED',
    message: rateLimitMessages[operation],
  },
});

export const createEndpointRateLimiter = (
  operation: RateLimitedOperation,
  windowMs: number,
  limit: number,
): RequestHandler =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_request, response) => {
      response.status(429).json(rateLimitResponse(operation));
    },
  });
