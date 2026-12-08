import { describe, expect, it } from 'vitest';

import { TO_BE_CONFIRMED } from './common.js';
import {
  clarificationQuestionSchema,
  deliverableSchema,
  projectBriefSchema,
} from './brief.js';
import {
  analyzeRequestSchema,
  analyzeResponseSchema,
  MAX_REQUEST_LENGTH,
} from './analyze.js';

const confirmedField = (value: string) => ({
  status: 'confirmed' as const,
  value,
});

const unresolvedField = (status: 'unclear' | 'missing') => ({
  status,
  value: TO_BE_CONFIRMED,
});

const validAnalyzeResponse = {
  language: 'english',
  originalRequest: 'Customers need to book appointments online.',
  brief: {
    projectName: confirmedField('Appointment Portal'),
    summary: confirmedField('A portal for booking appointments.'),
    objectives: confirmedField('Reduce manual scheduling.'),
    targetAudience: confirmedField('Existing customers.'),
    scope: confirmedField('Web application.'),
    exclusions: unresolvedField('missing'),
    functionality: confirmedField('Online appointment booking.'),
    design: unresolvedField('missing'),
    content: unresolvedField('missing'),
    responsibilities: unresolvedField('missing'),
    constraints: unresolvedField('missing'),
    timeline: unresolvedField('unclear'),
    budget: unresolvedField('missing'),
    successCriteria: confirmedField('Fewer scheduling calls.'),
  },
  requirements: [
    {
      id: 'requirement-1',
      category: 'functionality',
      label: 'Online booking',
      status: 'confirmed',
      value: 'Customers can book appointments online.',
      evidence: [
        {
          source: 'original_request',
          excerpt: 'Customers need to book appointments online.',
          startIndex: 0,
          endIndex: 43,
        },
      ],
    },
    {
      id: 'requirement-2',
      category: 'budget',
      label: 'Project budget',
      status: 'missing',
      value: TO_BE_CONFIRMED,
    },
  ],
  deliverables: [
    {
      id: 'deliverable-1',
      name: 'Booking interface',
      description: 'Customer-facing appointment booking interface.',
      requirementIds: ['requirement-1'],
    },
  ],
  clarificationQuestions: [
    {
      id: 'question-1',
      question: 'What budget has been allocated to the project?',
      whyItMatters: 'The budget affects project choices.',
      suggestedAnswers: [],
      priority: 'high',
      requirementIds: ['requirement-2'],
    },
  ],
};

describe('analyzeRequestSchema', () => {
  it('accepts a valid request without altering the original input', () => {
    const request = '  Build an appointment booking portal.  ';

    expect(analyzeRequestSchema.parse({ request }).request).toBe(request);
  });

  it.each(['', '   ', '\n\t'])('rejects an empty request', (request) => {
    expect(analyzeRequestSchema.safeParse({ request }).success).toBe(false);
  });

  it('accepts and preserves a request at exactly the maximum length', () => {
    const request = ` ${'A'.repeat(MAX_REQUEST_LENGTH - 2)} `;

    expect(analyzeRequestSchema.parse({ request }).request).toBe(request);
    expect(request).toHaveLength(MAX_REQUEST_LENGTH);
  });

  it('rejects a request above the maximum length', () => {
    const request = 'A'.repeat(MAX_REQUEST_LENGTH + 1);
    const result = analyzeRequestSchema.safeParse({ request });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContainEqual(
        expect.objectContaining({
          path: ['request'],
          message: 'Request must be 30,000 characters or fewer',
        }),
      );
    }
  });

  it('defaults to English and accepts Hinglish output', () => {
    expect(
      analyzeRequestSchema.parse({ request: 'Build a site.' }).language,
    ).toBe('english');
    expect(
      analyzeRequestSchema.parse({
        request: 'Mujhe website chahiye.',
        language: 'hinglish',
      }).language,
    ).toBe('hinglish');
    expect(
      analyzeRequestSchema.safeParse({
        request: 'Build a site.',
        language: 'hindi',
      }).success,
    ).toBe(false);
  });
});

describe('analyzeResponseSchema', () => {
  it('accepts a valid structured response', () => {
    expect(analyzeResponseSchema.safeParse(validAnalyzeResponse).success).toBe(
      true,
    );
  });

  it('requires unresolved brief fields to remain To be confirmed', () => {
    const result = projectBriefSchema.safeParse({
      ...validAnalyzeResponse.brief,
      timeline: {
        status: 'unclear',
        value: 'Approximately six weeks',
      },
    });

    expect(result.success).toBe(false);
  });

  it('allows an unclear brief field to preserve confirmed information while marking pending details', () => {
    const result = projectBriefSchema.safeParse({
      ...validAnalyzeResponse.brief,
      functionality: {
        status: 'unclear',
        value:
          'Confirmed:\n- Customers can book appointments online.\n\nPending: To be confirmed',
      },
    });

    expect(result.success).toBe(true);
  });

  it('requires the unchanged original request in an analysis response', () => {
    const responseWithoutRequest: Record<string, unknown> = {
      ...validAnalyzeResponse,
    };
    delete responseWithoutRequest.originalRequest;

    expect(
      analyzeResponseSchema.safeParse(responseWithoutRequest).success,
    ).toBe(false);
  });

  it.each([TO_BE_CONFIRMED, ` ${TO_BE_CONFIRMED} `])(
    'rejects the unresolved placeholder for a confirmed brief field',
    (value) => {
      const result = projectBriefSchema.safeParse({
        ...validAnalyzeResponse.brief,
        timeline: confirmedField(value),
      });

      expect(result.success).toBe(false);
    },
  );

  it('requires requirement IDs to be unique', () => {
    const result = analyzeResponseSchema.safeParse({
      ...validAnalyzeResponse,
      requirements: [
        ...validAnalyzeResponse.requirements,
        { ...validAnalyzeResponse.requirements[0] },
      ],
    });

    expect(result.success).toBe(false);
  });

  it('requires deliverable IDs to be unique', () => {
    const result = analyzeResponseSchema.safeParse({
      ...validAnalyzeResponse,
      deliverables: [
        ...validAnalyzeResponse.deliverables,
        { ...validAnalyzeResponse.deliverables[0] },
      ],
    });

    expect(result.success).toBe(false);
  });

  it('requires clarification question IDs to be unique', () => {
    const result = analyzeResponseSchema.safeParse({
      ...validAnalyzeResponse,
      clarificationQuestions: [
        ...validAnalyzeResponse.clarificationQuestions,
        { ...validAnalyzeResponse.clarificationQuestions[0] },
      ],
    });

    expect(result.success).toBe(false);
  });

  it('rejects duplicate requirement links in a deliverable', () => {
    const result = deliverableSchema.safeParse({
      ...validAnalyzeResponse.deliverables[0],
      requirementIds: ['requirement-1', 'requirement-1'],
    });

    expect(result.success).toBe(false);
  });

  it('rejects duplicate requirement links in a clarification question', () => {
    const result = clarificationQuestionSchema.safeParse({
      ...validAnalyzeResponse.clarificationQuestions[0],
      requirementIds: ['requirement-2', 'requirement-2'],
    });

    expect(result.success).toBe(false);
  });

  it('requires deliverables to reference confirmed requirement IDs', () => {
    const result = analyzeResponseSchema.safeParse({
      ...validAnalyzeResponse,
      deliverables: [
        {
          ...validAnalyzeResponse.deliverables[0],
          requirementIds: ['unknown-requirement'],
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it('rejects deliverables that reference unclear requirements', () => {
    const result = analyzeResponseSchema.safeParse({
      ...validAnalyzeResponse,
      requirements: [
        ...validAnalyzeResponse.requirements,
        {
          id: 'requirement-3',
          category: 'design',
          label: 'Visual direction',
          status: 'unclear',
          value: 'The interface should have a modern style.',
          evidence: [
            {
              source: 'original_request',
              excerpt: 'The interface should look modern.',
              startIndex: 0,
              endIndex: 33,
            },
          ],
        },
      ],
      deliverables: [
        {
          ...validAnalyzeResponse.deliverables[0],
          requirementIds: ['requirement-3'],
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it('rejects deliverables that reference missing requirements', () => {
    const result = analyzeResponseSchema.safeParse({
      ...validAnalyzeResponse,
      deliverables: [
        {
          ...validAnalyzeResponse.deliverables[0],
          requirementIds: ['requirement-2'],
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it('requires questions to reference unresolved requirement IDs', () => {
    const result = analyzeResponseSchema.safeParse({
      ...validAnalyzeResponse,
      clarificationQuestions: [
        {
          ...validAnalyzeResponse.clarificationQuestions[0],
          requirementIds: ['requirement-1'],
        },
      ],
    });

    expect(result.success).toBe(false);
  });
});
