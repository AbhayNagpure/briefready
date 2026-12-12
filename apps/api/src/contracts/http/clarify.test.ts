import { describe, expect, it } from 'vitest';

import { MAX_REQUEST_LENGTH, type AnalyzeResponse } from './analyze.js';
import { clarifyRequestSchema, clientAnswerHistorySchema } from './clarify.js';

const missingField = { status: 'missing', value: 'To be confirmed' } as const;
const previousAnalysis: AnalyzeResponse = {
  language: 'english',
  originalRequest: '  Build a portfolio website.  ',
  brief: {
    projectName: missingField,
    summary: missingField,
    objectives: missingField,
    targetAudience: missingField,
    scope: missingField,
    exclusions: missingField,
    functionality: missingField,
    design: missingField,
    content: missingField,
    responsibilities: missingField,
    constraints: missingField,
    timeline: missingField,
    budget: missingField,
    successCriteria: missingField,
  },
  requirements: [
    {
      id: 'requirement-1',
      category: 'functionality',
      label: 'Required functionality',
      status: 'missing',
      value: 'To be confirmed',
    },
  ],
  deliverables: [],
  clarificationQuestions: [
    {
      id: 'question-1',
      question: 'What functionality is required?',
      whyItMatters: 'This answer changes the work and cost.',
      suggestedAnswers: [],
      priority: 'high',
      requirementIds: ['requirement-1'],
    },
  ],
};

const validRequest = {
  language: 'english',
  originalRequest: previousAnalysis.originalRequest,
  previousAnalysis,
  previousAnswers: [],
  answers: [
    {
      questionId: 'question-1',
      question: 'What functionality is required?',
      status: 'answered',
      answer: '  Visitors can submit a contact form.  ',
    },
  ],
} as const;

describe('clarifyRequestSchema', () => {
  it('accepts an explicit answer without changing its wording', () => {
    const result = clarifyRequestSchema.parse(validRequest);

    expect(result.answers[0]).toMatchObject({
      answer: '  Visitors can submit a contact form.  ',
    });
  });

  it('accepts an explicitly skipped unresolved question', () => {
    expect(
      clarifyRequestSchema.safeParse({
        ...validRequest,
        answers: [
          {
            questionId: 'question-1',
            question: 'What functionality is required?',
            status: 'skipped',
          },
        ],
      }).success,
    ).toBe(true);
  });

  it('rejects whitespace-only answers', () => {
    const result = clarifyRequestSchema.safeParse({
      ...validRequest,
      answers: [{ ...validRequest.answers[0], answer: '   ' }],
    });

    expect(result.success).toBe(false);
  });

  it('rejects a changed original request', () => {
    const result = clarifyRequestSchema.safeParse({
      ...validRequest,
      originalRequest: 'Build something else.',
    });

    expect(result.success).toBe(false);
  });

  it('accepts and preserves a maximum-length original request', () => {
    const originalRequest = ` ${'A'.repeat(MAX_REQUEST_LENGTH - 2)} `;
    const result = clarifyRequestSchema.parse({
      ...validRequest,
      originalRequest,
      previousAnalysis: { ...previousAnalysis, originalRequest },
    });

    expect(result.originalRequest).toBe(originalRequest);
    expect(result.previousAnalysis.originalRequest).toBe(originalRequest);
    expect(result.originalRequest).toHaveLength(MAX_REQUEST_LENGTH);
  });

  it('rejects an original request above the maximum length', () => {
    const originalRequest = 'A'.repeat(MAX_REQUEST_LENGTH + 1);
    const result = clarifyRequestSchema.safeParse({
      ...validRequest,
      originalRequest,
      previousAnalysis: { ...previousAnalysis, originalRequest },
    });

    expect(result.success).toBe(false);
  });

  it('rejects a language change during clarification', () => {
    expect(
      clarifyRequestSchema.safeParse({
        ...validRequest,
        language: 'hinglish',
      }).success,
    ).toBe(false);
  });

  it('rejects duplicate and already-resolved answer references', () => {
    const result = clarifyRequestSchema.safeParse({
      ...validRequest,
      answers: [validRequest.answers[0], validRequest.answers[0]],
    });

    expect(result.success).toBe(false);
  });

  it('rejects question text that does not match the referenced question', () => {
    const result = clarifyRequestSchema.safeParse({
      ...validRequest,
      answers: [
        {
          ...validRequest.answers[0],
          question: 'A fabricated question?',
        },
      ],
    });

    expect(result.success).toBe(false);
  });
});

describe('clientAnswerHistorySchema', () => {
  const answer = {
    id: 'client-answer-1',
    questionId: 'question-1',
    question: 'What functionality is required?',
    status: 'answered' as const,
    answer: 'Visitors can submit a contact form.',
  };

  it('allows later evidence for the same question when record IDs differ', () => {
    expect(
      clientAnswerHistorySchema.safeParse([
        answer,
        { ...answer, id: 'client-answer-2' },
      ]).success,
    ).toBe(true);
  });

  it('rejects duplicate answer record IDs', () => {
    expect(clientAnswerHistorySchema.safeParse([answer, answer]).success).toBe(
      false,
    );
  });
});
