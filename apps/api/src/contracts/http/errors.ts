import { z } from 'zod';

import { nonWhitespaceStringSchema } from './common.js';

export const apiErrorCodeSchema = z.enum([
  'VALIDATION_ERROR',
  'BAD_REQUEST',
  'RATE_LIMITED',
  'UPSTREAM_RATE_LIMITED',
  'UPSTREAM_TIMEOUT',
  'UPSTREAM_UNAVAILABLE',
  'INTERVIEW_ANSWER_NOT_APPLIED',
  'SCOPE_PROPOSAL_STALE',
  'READINESS_ASSESSMENT_STALE',
  'ORIGIN_NOT_ALLOWED',
  'INVALID_INTERVIEW_TRANSITION',
  'INTERVIEW_REVISION_CONFLICT',
  'NOT_FOUND',
  'INTERNAL_SERVER_ERROR',
]);

export const apiErrorResponseSchema = z
  .object({
    error: z
      .object({
        code: apiErrorCodeSchema,
        message: nonWhitespaceStringSchema,
        details: z
          .array(
            z
              .object({
                path: z.array(
                  z.union([z.string(), z.number().int().nonnegative()]),
                ),
                message: nonWhitespaceStringSchema,
              })
              .strict(),
          )
          .optional(),
      })
      .strict(),
  })
  .strict();

export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;
export type ApiErrorResponse = z.infer<typeof apiErrorResponseSchema>;
