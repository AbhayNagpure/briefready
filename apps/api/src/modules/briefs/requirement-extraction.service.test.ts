import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestStructuredJsonCompletionMock = vi.hoisted(() => vi.fn());

vi.mock(
  '../../integrations/structured-completion.js',
  async (importOriginal) => {
    const integration =
      await importOriginal<
        typeof import('../../integrations/structured-completion.js')
      >();

    return {
      ...integration,
      requestStructuredJsonCompletion: requestStructuredJsonCompletionMock,
    };
  },
);

import { StructuredCompletionError as GroqIntegrationError } from '../../integrations/structured-completion.js';
import {
  buildAdaptiveRequirementClarificationSystemPrompt,
  buildRequirementClarificationSystemPrompt,
  buildRequirementExtractionSystemPrompt,
  requirementClarificationSystemPrompt,
  requirementExtractionSystemPrompt,
} from './requirement-extraction.prompt.js';
import { rawRequirementExtractionJsonSchema } from './requirement-extraction-response.schema.js';
import {
  extractRequirements,
  type AdaptiveExtractionContext,
} from './requirement-extraction.service.js';

const suggestedAnswers = [
  { label: 'Share a fixed date', tradeoff: null },
  { label: 'Use a flexible date range', tradeoff: null },
  { label: 'No fixed date yet', tradeoff: null },
] as const;

const validResponse = {
  requirements: [
    {
      category: 'functionality',
      kind: 'requirement',
      basis: 'explicit_requirement',
      statement: 'Customers must be able to book appointments online.',
      status: 'confirmed',
      sourceQuotations: ['Customers must be able to book appointments online.'],
      suggestedClarificationQuestion: null,
    },
    {
      category: 'timeline',
      kind: 'requirement',
      basis: 'missing_decision',
      statement: 'The required launch date is not specified.',
      status: 'missing',
      sourceQuotations: [],
      suggestedClarificationQuestion: {
        question: 'What is the required launch date?',
        whyItMatters: 'The date affects delivery planning.',
        suggestedAnswers,
        priority: 'high',
      },
    },
  ],
} as const;

beforeEach(() => {
  requestStructuredJsonCompletionMock.mockReset();
});

describe('extractRequirements', () => {
  it('returns validated requirements and preserves the original client input', async () => {
    const clientRequest =
      '  Customers must be able to book appointments online.\nKeep this wording unchanged.  ';
    requestStructuredJsonCompletionMock.mockResolvedValue(validResponse);

    await expect(extractRequirements(clientRequest)).resolves.toEqual(
      validResponse.requirements,
    );
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledOnce();
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledWith({
      systemInstructions: requirementExtractionSystemPrompt,
      userMessages: [clientRequest],
      responseSchema: {
        name: 'briefready_requirement_extraction',
        schema: rawRequirementExtractionJsonSchema,
      },
    });
  });

  it('preserves safe provider failures', async () => {
    const providerError = new GroqIntegrationError(
      'RATE_LIMIT_ERROR',
      'Groq rate limit exceeded',
    );
    requestStructuredJsonCompletionMock.mockRejectedValue(providerError);

    await expect(extractRequirements('Synthetic request')).rejects.toBe(
      providerError,
    );
  });

  it('requests natural Hinglish while keeping the original message separate', async () => {
    requestStructuredJsonCompletionMock.mockResolvedValue(validResponse);
    const originalRequest = '  Mujhe ek website chahiye.  ';

    await extractRequirements(originalRequest, [], 'hinglish');

    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledWith({
      systemInstructions: buildRequirementExtractionSystemPrompt('hinglish'),
      userMessages: [originalRequest],
      responseSchema: expect.any(Object),
    });
    expect(
      requestStructuredJsonCompletionMock.mock.calls[0]?.[0].systemInstructions,
    ).toContain('Roman-script Hinglish');
  });

  it('passes the original request and explicit answers as separate user messages', async () => {
    requestStructuredJsonCompletionMock.mockResolvedValue(validResponse);
    const originalRequest = '  Build a portfolio website.  ';
    const answer = '  Visitors can submit a contact form.  ';

    await extractRequirements(originalRequest, [
      { question: 'What functionality is required?', answer },
    ]);

    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledWith({
      systemInstructions: requirementClarificationSystemPrompt,
      userMessages: [
        originalRequest,
        `Clarification question: What functionality is required?\nClient answer: ${answer}`,
      ],
      responseSchema: expect.any(Object),
    });
  });

  it('uses a Hinglish wrapper without changing the client answer', async () => {
    requestStructuredJsonCompletionMock.mockResolvedValue(validResponse);
    const originalRequest = 'Mujhe portfolio website chahiye.';
    const answer = '  Local families aur nearby customers  ';

    await extractRequirements(
      originalRequest,
      [{ question: 'Website kaun use karega?', answer }],
      'hinglish',
    );

    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledWith({
      systemInstructions: buildRequirementClarificationSystemPrompt('hinglish'),
      userMessages: [
        originalRequest,
        `Sawaal: Website kaun use karega?\nClient ka answer: ${answer}`,
      ],
      responseSchema: expect.any(Object),
    });
  });

  it('preserves malformed-response failures from the provider boundary', async () => {
    const malformedResponseError = new GroqIntegrationError(
      'MALFORMED_RESPONSE',
      'Groq returned malformed JSON',
    );
    requestStructuredJsonCompletionMock.mockRejectedValue(
      malformedResponseError,
    );

    await expect(extractRequirements('Synthetic request')).rejects.toBe(
      malformedResponseError,
    );
  });

  it.each([
    {
      name: 'an unsupported requirement status',
      response: {
        requirements: [{ ...validResponse.requirements[0], status: 'pending' }],
      },
    },
    {
      name: 'a missing source quotation',
      response: {
        requirements: [
          { ...validResponse.requirements[0], sourceQuotations: [] },
        ],
      },
    },
    {
      name: 'an empty requirements collection',
      response: { requirements: [] },
    },
  ])(
    'rejects $name without exposing validation details',
    async ({ response }) => {
      requestStructuredJsonCompletionMock.mockResolvedValue(response);

      await expect(
        extractRequirements('Synthetic request'),
      ).rejects.toMatchObject({
        name: 'StructuredCompletionError',
        code: 'MALFORMED_RESPONSE',
        message:
          'The AI service returned an invalid requirement extraction response',
      });
    },
  );

  it('prioritizes the active decision without duplicating its question', async () => {
    const activeRequirementId = 'requirement-active';
    const activeQuestionId = 'question-active';
    const completeEarlierAnswer = `Keep this evidence complete: ${'detail '.repeat(120)}`;
    const requirements = [
      ...Array.from({ length: 50 }, (_, index) => ({
        id: `requirement-${index + 1}`,
        category: 'functionality' as const,
        label: 'Required functionality',
        status: 'missing' as const,
        value: 'To be confirmed' as const,
      })),
      {
        id: activeRequirementId,
        category: 'functionality' as const,
        label: 'Required functionality',
        status: 'missing' as const,
        value: 'To be confirmed' as const,
      },
    ];
    const questionFor = (index: number) => ({
      id: `question-${index + 1}`,
      question: `Earlier question ${index + 1}?`,
      whyItMatters: 'It affects the work.',
      suggestedAnswers: [],
      priority: 'medium' as const,
      requirementIds: [`requirement-${index + 1}`],
    });
    const remainingQuestions = [
      ...Array.from({ length: 50 }, (_, index) => questionFor(index)),
      {
        id: activeQuestionId,
        question: 'How should the active decision work?',
        whyItMatters: 'It affects the work.',
        suggestedAnswers: [],
        priority: 'high' as const,
        requirementIds: [activeRequirementId],
      },
    ];
    const adaptiveContext: AdaptiveExtractionContext = {
      requirements,
      answerHistory: [
        {
          id: 'client-answer-earlier',
          questionId: 'question-earlier',
          question: 'What details did the client provide earlier?',
          status: 'answered',
          answer: completeEarlierAnswer,
        },
      ],
      remainingQuestions,
      skippedQuestions: [],
      activeRequirementId,
      activeQuestionId,
      activeQuestionRequirementIds: [activeRequirementId],
    };
    requestStructuredJsonCompletionMock.mockResolvedValue({ requirements: [] });

    await extractRequirements(
      'Build a booking website.',
      [
        {
          id: 'client-answer-1',
          question: 'How should the active decision work?',
          answer: 'I am still deciding.',
        },
      ],
      'english',
      { adaptiveContext },
    );

    const contextMessage = requestStructuredJsonCompletionMock.mock
      .calls[0]?.[0].userMessages[1] as string;
    expect(
      requestStructuredJsonCompletionMock.mock.calls[0]?.[0].systemInstructions,
    ).toBe(buildAdaptiveRequirementClarificationSystemPrompt('english'));
    expect(
      requestStructuredJsonCompletionMock.mock.calls[0]?.[0].systemInstructions,
    ).toContain('first update its supplied requirement ID');
    const serializedContext = contextMessage.slice(
      contextMessage.indexOf('\n') + 1,
    );
    const parsedContext = JSON.parse(serializedContext) as {
      active: { questionId: string; requirementId: string };
      previousAnswers: { id: string; answer: string }[];
      requirements: { id: string }[];
      remainingDecisions: { id: string }[];
    };
    expect(parsedContext.active).toMatchObject({
      questionId: activeQuestionId,
      requirementId: activeRequirementId,
    });
    expect(parsedContext.requirements[0]?.id).toBe(activeRequirementId);
    expect(parsedContext.requirements).toHaveLength(51);
    expect(parsedContext.previousAnswers).toContainEqual({
      id: 'client-answer-earlier',
      question: 'What details did the client provide earlier?',
      answer: completeEarlierAnswer,
    });
    expect(parsedContext.remainingDecisions).toHaveLength(50);
    expect(parsedContext.remainingDecisions).not.toContainEqual(
      expect.objectContaining({ id: activeQuestionId }),
    );
  });

  it('rejects oversized adaptive context without truncating identifiers or calling the provider', async () => {
    const longRequirementId = `requirement-${'x'.repeat(20_000)}`;
    const adaptiveContext: AdaptiveExtractionContext = {
      requirements: [
        {
          id: longRequirementId,
          category: 'functionality',
          label: 'Required functionality',
          status: 'missing',
          value: 'To be confirmed',
        },
      ],
      answerHistory: [],
      remainingQuestions: [
        {
          id: 'question-active',
          question: 'How should this work?',
          whyItMatters: 'It affects the work.',
          suggestedAnswers: [],
          priority: 'high',
          requirementIds: [longRequirementId],
        },
      ],
      skippedQuestions: [],
      activeRequirementId: longRequirementId,
      activeQuestionId: 'question-active',
      activeQuestionRequirementIds: [longRequirementId],
    };

    await expect(
      extractRequirements(
        'Build a booking website.',
        [
          {
            id: 'client-answer-1',
            question: 'How should this work?',
            answer: 'Use email.',
          },
        ],
        'english',
        { adaptiveContext },
      ),
    ).rejects.toMatchObject({
      code: 'INVALID_REQUEST',
      message: 'Adaptive interview context exceeds the supported size',
    });
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });
});
