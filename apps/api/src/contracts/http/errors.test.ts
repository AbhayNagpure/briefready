import { describe, expect, it } from 'vitest';

import { apiErrorResponseSchema } from './errors.js';

describe('apiErrorResponseSchema', () => {
  it('accepts a consistent error response with validation details', () => {
    const result = apiErrorResponseSchema.safeParse({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The request body is invalid.',
        details: [
          {
            path: ['request'],
            message: 'Request must not be empty.',
          },
        ],
      },
    });

    expect(result.success).toBe(true);
  });

  it('rejects unsupported error codes', () => {
    const result = apiErrorResponseSchema.safeParse({
      error: {
        code: 'UNKNOWN_ERROR',
        message: 'An unknown error occurred.',
      },
    });

    expect(result.success).toBe(false);
  });

  it.each([
    'INVALID_INTERVIEW_TRANSITION',
    'INTERVIEW_REVISION_CONFLICT',
    'INTERVIEW_ANSWER_NOT_APPLIED',
    'SCOPE_PROPOSAL_STALE',
    'READINESS_ASSESSMENT_STALE',
  ])('accepts the %s interview error code', (code) => {
    expect(
      apiErrorResponseSchema.safeParse({
        error: { code, message: 'The interview state could not be updated.' },
      }).success,
    ).toBe(true);
  });
});
