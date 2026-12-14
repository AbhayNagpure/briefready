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

import type { AnalyzeResponse } from '../../contracts/http/analyze.js';
import type { ClientAnswerRecord } from '../../contracts/http/clarify.js';
import type {
  InterviewNextRequest,
  InterviewSnapshot,
} from '../../contracts/http/interview.js';
import type { Requirement } from '../../contracts/http/requirements.js';
import { StructuredCompletionError as GroqIntegrationError } from '../../integrations/structured-completion.js';
import { buildStructuredBrief } from './brief-builder.service.js';
import { advanceInterview } from './interview.service.js';

const originalRequest =
  'Build a booking website. The work covers the website only. It is complete when the website is deployed.';

const originalEvidence = (excerpt: string) => ({
  source: 'original_request' as const,
  excerpt,
  startIndex: originalRequest.indexOf(excerpt),
  endIndex: originalRequest.indexOf(excerpt) + excerpt.length,
});

const existingAnswer: ClientAnswerRecord = {
  id: 'client-answer-7',
  questionId: 'question-audience',
  question: 'Who will use the website?',
  status: 'answered',
  answer: 'Local businesses will use the website.',
};

const requirements: Requirement[] = [
  {
    id: 'requirement-project',
    category: 'project_overview',
    label: 'Project overview',
    status: 'confirmed',
    value: 'Build a booking website.',
    evidence: [originalEvidence('Build a booking website.')],
  },
  {
    id: 'requirement-scope',
    category: 'scope',
    label: 'Project scope',
    status: 'confirmed',
    value: 'The work covers the website only.',
    evidence: [originalEvidence('The work covers the website only.')],
  },
  {
    id: 'requirement-completion',
    category: 'success_criteria',
    label: 'Success criteria',
    status: 'confirmed',
    value: 'It is complete when the website is deployed.',
    evidence: [
      originalEvidence('It is complete when the website is deployed.'),
    ],
  },
  {
    id: 'requirement-audience',
    category: 'target_audience',
    label: 'Target audience',
    status: 'confirmed',
    value: existingAnswer.answer,
    evidence: [
      {
        source: 'client_answer',
        clientAnswerId: existingAnswer.id,
        excerpt: existingAnswer.answer,
      },
    ],
  },
  {
    id: 'requirement-booking-method',
    category: 'functionality',
    label: 'Required functionality',
    status: 'missing',
    value: 'To be confirmed',
  },
  {
    id: 'requirement-booking-owner',
    category: 'responsibilities',
    label: 'Project responsibilities',
    status: 'missing',
    value: 'To be confirmed',
  },
  {
    id: 'requirement-booking-details',
    category: 'content',
    label: 'Content requirements',
    status: 'missing',
    value: 'To be confirmed',
  },
];

const bookingQuestion = {
  id: 'question-booking',
  question: 'How will bookings work, and who will reply?',
  whyItMatters: 'This decides the booking work and responsibility.',
  suggestedAnswers: [],
  priority: 'high' as const,
  requirementIds: ['requirement-booking-method', 'requirement-booking-owner'],
};

const detailsQuestion = {
  id: 'question-details',
  question: 'What details should each booking include?',
  whyItMatters: 'This decides what information customers must provide.',
  suggestedAnswers: [],
  priority: 'medium' as const,
  requirementIds: ['requirement-booking-details'],
};

const createAnalysis = (): AnalyzeResponse => ({
  ...buildStructuredBrief({
    originalRequest,
    requirements,
    exclusionRequirementIds: [],
  }),
  clarificationQuestions: [bookingQuestion, detailsQuestion],
});

const startRequest = (analysis: AnalyzeResponse): InterviewNextRequest => ({
  previousAnalysis: analysis,
  snapshot: null,
  expectedRevision: 0,
  action: { type: 'start', answerHistory: [existingAnswer] },
});

const answerRequest = (
  analysis: AnalyzeResponse,
  snapshot: InterviewSnapshot,
  answer: string,
): InterviewNextRequest => {
  const question = analysis.clarificationQuestions.find(
    ({ id }) => id === snapshot.activeQuestionId,
  );
  if (question === undefined || snapshot.activeRequirementId === null) {
    throw new Error('Expected an active interview question');
  }

  return {
    previousAnalysis: analysis,
    snapshot,
    expectedRevision: snapshot.revision,
    action: {
      type: 'answer',
      requirementId: snapshot.activeRequirementId,
      response: {
        questionId: question.id,
        question: question.question,
        status: 'answered',
        answer,
      },
    },
  };
};

const firstLlmResponse = {
  requirements: [
    {
      category: 'functionality',
      kind: 'requirement',
      basis: 'explicit_requirement',
      statement: 'Customers will send booking requests by email.',
      status: 'confirmed',
      operation: 'resolve',
      targetRequirementId: 'requirement-booking-method',
      evidenceReferences: [
        {
          source: 'client_answer',
          clientAnswerId: 'client-answer-2',
          quotation: 'Customers will send booking requests by email.',
        },
      ],
      suggestedClarificationQuestion: null,
    },
    {
      category: 'responsibilities',
      kind: 'requirement',
      basis: 'explicit_requirement',
      statement: 'The client will reply to every booking request.',
      status: 'confirmed',
      operation: 'resolve',
      targetRequirementId: 'requirement-booking-owner',
      evidenceReferences: [
        {
          source: 'client_answer',
          clientAnswerId: 'client-answer-2',
          quotation: 'I will reply to every booking request.',
        },
      ],
      suggestedClarificationQuestion: null,
    },
  ],
};

const secondLlmResponse = {
  requirements: [
    {
      category: 'content',
      kind: 'requirement',
      basis: 'explicit_requirement',
      statement: 'Each booking must include a name and preferred date.',
      status: 'confirmed',
      operation: 'resolve',
      targetRequirementId: 'requirement-booking-details',
      evidenceReferences: [
        {
          source: 'client_answer',
          clientAnswerId: 'client-answer-3',
          quotation: 'Each booking must include a name and preferred date.',
        },
      ],
      suggestedClarificationQuestion: null,
    },
  ],
};

const clarificationSuggestion = {
  question: 'Which option should be used?',
  whyItMatters: 'This affects the required work.',
  suggestedAnswers: [
    { label: 'Option one', tradeoff: null },
    { label: 'Option two', tradeoff: null },
    { label: 'Option three', tradeoff: null },
  ],
  priority: 'high' as const,
};

beforeEach(() => {
  requestStructuredJsonCompletionMock.mockReset();
});

describe('adaptive interview clarification integration', () => {
  it('uses the clarification pipeline and preserves stable requirements and evidence across answers', async () => {
    requestStructuredJsonCompletionMock
      .mockResolvedValueOnce(firstLlmResponse)
      .mockResolvedValueOnce(secondLlmResponse);
    const initialAnalysis = createAnalysis();
    const originalProjectRequirement = initialAnalysis.requirements.find(
      ({ id }) => id === 'requirement-project',
    );
    const originalAudienceRequirement = initialAnalysis.requirements.find(
      ({ id }) => id === 'requirement-audience',
    );
    const started = await advanceInterview(startRequest(initialAnalysis));

    expect(started.snapshot.answerHistory).toEqual([existingAnswer]);
    expect(started.snapshot.activeQuestionId).toBe(bookingQuestion.id);

    const firstAnswer =
      'Customers will send booking requests by email. I will reply to every booking request.';
    const afterFirstAnswer = await advanceInterview(
      answerRequest(initialAnalysis, started.snapshot, firstAnswer),
    );

    expect(afterFirstAnswer.snapshot).toMatchObject({
      revision: 2,
      activeRequirementId: 'requirement-booking-details',
    });
    expect(afterFirstAnswer.analysis.requirements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'requirement-booking-method',
          status: 'confirmed',
        }),
        expect.objectContaining({
          id: 'requirement-booking-owner',
          status: 'confirmed',
        }),
      ]),
    );
    const confirmedBookingMethod = afterFirstAnswer.analysis.requirements.find(
      ({ id }) => id === 'requirement-booking-method',
    );
    const confirmedBookingOwner = afterFirstAnswer.analysis.requirements.find(
      ({ id }) => id === 'requirement-booking-owner',
    );

    const afterSecondAnswer = await advanceInterview(
      answerRequest(
        afterFirstAnswer.analysis,
        afterFirstAnswer.snapshot,
        'Each booking must include a name and preferred date.',
      ),
    );

    expect(afterSecondAnswer.snapshot).toMatchObject({
      phase: 'reviewing',
      revision: 3,
      activeRequirementId: null,
      activeQuestionId: null,
    });
    expect(afterSecondAnswer.analysis.requirements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'requirement-booking-method',
          status: 'confirmed',
        }),
        expect.objectContaining({
          id: 'requirement-booking-owner',
          status: 'confirmed',
        }),
        expect.objectContaining({
          id: 'requirement-booking-details',
          status: 'confirmed',
        }),
        confirmedBookingMethod,
        confirmedBookingOwner,
        originalProjectRequirement,
        originalAudienceRequirement,
      ]),
    );
    expect(afterSecondAnswer.snapshot.answerHistory).toHaveLength(3);
    expect(
      new Set(afterSecondAnswer.snapshot.answerHistory.map(({ id }) => id))
        .size,
    ).toBe(3);

    const secondProviderRequest =
      requestStructuredJsonCompletionMock.mock.calls[1]?.[0];
    expect(secondProviderRequest.systemInstructions).toContain(
      'Do not repeat answered or skipped questions',
    );
    expect(secondProviderRequest.userMessages).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Adaptive interview context JSON:'),
        expect.stringContaining(bookingQuestion.question),
      ]),
    );
  });

  it('does not advance revision or activations when the provider fails', async () => {
    const providerError = new GroqIntegrationError(
      'RATE_LIMIT_ERROR',
      'Sanitized provider failure',
    );
    requestStructuredJsonCompletionMock
      .mockRejectedValueOnce(providerError)
      .mockResolvedValueOnce(firstLlmResponse);
    const analysis = createAnalysis();
    const started = await advanceInterview(startRequest(analysis));
    const request = answerRequest(
      analysis,
      started.snapshot,
      'Customers will send booking requests by email. I will reply to every booking request.',
    );
    const originalInput = structuredClone(request);

    await expect(advanceInterview(request)).rejects.toBe(providerError);
    expect(request).toEqual(originalInput);
    expect(request.snapshot).toMatchObject({
      revision: 1,
      askedDecisions: [
        {
          requirementId: 'requirement-booking-method',
          askedAtRevision: 1,
        },
      ],
    });

    const retryResult = await advanceInterview(request);
    expect(retryResult.snapshot).toMatchObject({
      revision: 2,
      askedDecisions: [
        {
          requirementId: 'requirement-booking-method',
          askedAtRevision: 1,
        },
        {
          requirementId: 'requirement-booking-details',
          askedAtRevision: 2,
        },
      ],
    });
  });

  it('keeps same-category requirement IDs stable when the model returns them in reverse order', async () => {
    const sameCategoryRequirements = requirements.map((requirement) =>
      requirement.id === 'requirement-booking-owner'
        ? { ...requirement, category: 'functionality' as const }
        : requirement,
    );
    const analysis: AnalyzeResponse = {
      ...buildStructuredBrief({
        originalRequest,
        requirements: sameCategoryRequirements,
        exclusionRequirementIds: [],
      }),
      clarificationQuestions: [bookingQuestion],
    };
    requestStructuredJsonCompletionMock.mockResolvedValue({
      requirements: [
        {
          ...firstLlmResponse.requirements[1],
          category: 'functionality',
        },
        firstLlmResponse.requirements[0],
      ],
    });

    const started = await advanceInterview(startRequest(analysis));
    const result = await advanceInterview(
      answerRequest(
        analysis,
        started.snapshot,
        'Customers will send booking requests by email. I will reply to every booking request.',
      ),
    );

    expect(
      result.analysis.requirements.find(
        ({ id }) => id === 'requirement-booking-method',
      )?.value,
    ).toBe('Customers will send booking requests by email.');
    expect(
      result.analysis.requirements.find(
        ({ id }) => id === 'requirement-booking-owner',
      )?.value,
    ).toBe('The client will reply to every booking request.');
  });

  it('uses the explicitly referenced answer when a quotation also exists in the original request', async () => {
    requestStructuredJsonCompletionMock.mockResolvedValue({
      requirements: [
        firstLlmResponse.requirements[0],
        {
          category: 'scope',
          kind: 'requirement',
          basis: 'explicit_requirement',
          statement: 'The work covers the website only.',
          status: 'confirmed',
          operation: 'correct',
          targetRequirementId: 'requirement-scope',
          evidenceReferences: [
            {
              source: 'client_answer',
              clientAnswerId: 'client-answer-2',
              quotation: 'The work covers the website only.',
            },
          ],
          suggestedClarificationQuestion: null,
        },
      ],
    });
    const analysis = createAnalysis();
    const started = await advanceInterview(startRequest(analysis));
    const result = await advanceInterview(
      answerRequest(
        analysis,
        started.snapshot,
        'Customers will send booking requests by email. Correction: The work covers the website only.',
      ),
    );
    const scope = result.analysis.requirements.find(
      ({ id }) => id === 'requirement-scope',
    );

    expect(scope).toMatchObject({
      id: 'requirement-scope',
      status: 'confirmed',
      evidence: [
        {
          source: 'client_answer',
          clientAnswerId: 'client-answer-2',
          excerpt: 'The work covers the website only.',
        },
      ],
    });
  });

  it('does not downgrade an unrelated confirmed requirement for an unsupported conflict', async () => {
    requestStructuredJsonCompletionMock.mockResolvedValue({
      requirements: [
        firstLlmResponse.requirements[0],
        {
          category: 'project_overview',
          kind: 'requirement',
          basis: 'unresolved_decision',
          statement: 'The project type is unclear.',
          status: 'unclear',
          operation: 'conflict',
          targetRequirementId: 'requirement-project',
          evidenceReferences: [
            {
              source: 'client_answer',
              clientAnswerId: 'client-answer-2',
              quotation: 'Maybe email.',
            },
          ],
          suggestedClarificationQuestion: clarificationSuggestion,
        },
      ],
    });
    const analysis = createAnalysis();
    const originalProject = analysis.requirements.find(
      ({ id }) => id === 'requirement-project',
    );
    const started = await advanceInterview(startRequest(analysis));
    const result = await advanceInterview(
      answerRequest(
        analysis,
        started.snapshot,
        'Customers will send booking requests by email. Maybe email.',
      ),
    );

    expect(
      result.analysis.requirements.find(
        ({ id }) => id === 'requirement-project',
      ),
    ).toEqual(originalProject);
  });

  it('keeps a directly evidenced conflict unresolved under the stable requirement ID', async () => {
    const conflictingAnswer =
      'Customers will send booking requests by email. The booking website may need to become a scheduling app, but I have not confirmed this change.';
    requestStructuredJsonCompletionMock.mockResolvedValue({
      requirements: [
        firstLlmResponse.requirements[0],
        {
          category: 'project_overview',
          kind: 'requirement',
          basis: 'unresolved_decision',
          statement: 'The requested project may be a scheduling app.',
          status: 'unclear',
          operation: 'conflict',
          targetRequirementId: 'requirement-project',
          evidenceReferences: [
            {
              source: 'original_request',
              clientAnswerId: null,
              quotation: 'Build a booking website.',
            },
            {
              source: 'client_answer',
              clientAnswerId: 'client-answer-2',
              quotation: conflictingAnswer,
            },
          ],
          suggestedClarificationQuestion: clarificationSuggestion,
        },
      ],
    });
    const analysis = createAnalysis();
    const started = await advanceInterview(startRequest(analysis));
    const result = await advanceInterview(
      answerRequest(analysis, started.snapshot, conflictingAnswer),
    );

    expect(
      result.analysis.requirements.find(
        ({ id }) => id === 'requirement-project',
      ),
    ).toMatchObject({
      id: 'requirement-project',
      status: 'unclear',
      value: 'The requested project may be a scheduling app.',
    });
  });

  it('adds and deduplicates directly relevant missing decisions', async () => {
    const discovery = {
      category: 'timeline',
      kind: 'requirement',
      basis: 'missing_decision',
      statement: 'Notification timing is not decided.',
      status: 'missing',
      operation: 'discover',
      targetRequirementId: null,
      evidenceReferences: [],
      suggestedClarificationQuestion: {
        ...clarificationSuggestion,
        question: 'When should booking notifications be sent?',
      },
    } as const;
    requestStructuredJsonCompletionMock.mockResolvedValue({
      requirements: [firstLlmResponse.requirements[0], discovery, discovery],
    });
    const analysis = createAnalysis();
    const started = await advanceInterview(startRequest(analysis));
    const result = await advanceInterview(
      answerRequest(
        analysis,
        started.snapshot,
        'Customers will send booking requests by email. Notification timing is not decided.',
      ),
    );

    expect(
      result.analysis.clarificationQuestions.filter(
        ({ question }) =>
          question === 'When should booking notifications be sent?',
      ),
    ).toHaveLength(1);
  });

  it('includes skipped decisions in bounded context and makes one provider call', async () => {
    requestStructuredJsonCompletionMock.mockResolvedValue({
      requirements: [
        {
          ...secondLlmResponse.requirements[0],
          evidenceReferences: [
            {
              source: 'client_answer',
              clientAnswerId: 'client-answer-2',
              quotation: 'Each booking must include a name and preferred date.',
            },
          ],
        },
      ],
    });
    const analysis = createAnalysis();
    const started = await advanceInterview(startRequest(analysis));
    const activeQuestion = analysis.clarificationQuestions.find(
      ({ id }) => id === started.snapshot.activeQuestionId,
    );
    if (
      activeQuestion === undefined ||
      started.snapshot.activeRequirementId === null
    ) {
      throw new Error('Expected an active question');
    }
    const skipped = await advanceInterview({
      previousAnalysis: analysis,
      snapshot: started.snapshot,
      expectedRevision: started.snapshot.revision,
      action: {
        type: 'skip',
        requirementId: started.snapshot.activeRequirementId,
        response: {
          questionId: activeQuestion.id,
          question: activeQuestion.question,
          status: 'skipped',
        },
      },
    });

    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
    await advanceInterview(
      answerRequest(
        skipped.analysis,
        skipped.snapshot,
        'Each booking must include a name and preferred date.',
      ),
    );

    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledTimes(1);
    const contextMessage = requestStructuredJsonCompletionMock.mock
      .calls[0]?.[0].userMessages[1] as string;
    expect(contextMessage).toContain('skippedQuestions');
    expect(contextMessage).toContain(
      'how will bookings work and who will reply',
    );
  });

  it('rejects revision overflow before calling the provider', async () => {
    const analysis = createAnalysis();
    const started = await advanceInterview(startRequest(analysis));
    const overflowSnapshot: InterviewSnapshot = {
      ...started.snapshot,
      revision: Number.MAX_SAFE_INTEGER,
      askedDecisions: started.snapshot.askedDecisions.map((decision) => ({
        ...decision,
        askedAtRevision: Number.MAX_SAFE_INTEGER,
      })),
    };

    await expect(
      advanceInterview(
        answerRequest(analysis, overflowSnapshot, 'Use email bookings.'),
      ),
    ).rejects.toMatchObject({ code: 'INTERVIEW_REVISION_CONFLICT' });
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });

  it('rejects full answer history before calling the provider', async () => {
    const analysis = createAnalysis();
    const started = await advanceInterview(startRequest(analysis));
    const fullHistory = [
      existingAnswer,
      ...Array.from({ length: 49 }, (_, index) => ({
        id: `client-answer-history-${index}`,
        questionId: `question-history-${index}`,
        question: `Earlier question ${index}`,
        status: 'answered' as const,
        answer: `Earlier answer ${index}`,
      })),
    ];
    const fullSnapshot: InterviewSnapshot = {
      ...started.snapshot,
      answerHistory: fullHistory,
    };

    await expect(
      advanceInterview(
        answerRequest(analysis, fullSnapshot, 'Use email bookings.'),
      ),
    ).rejects.toMatchObject({
      code: 'INVALID_INTERVIEW_TRANSITION',
      message: 'The clarification answer history limit has been reached.',
    });
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: 'English',
      language: 'english' as const,
      answer:
        'Customers will send booking requests by email. Change the booking website to a scheduling app.',
      correctionQuotation: 'Change the booking website to a scheduling app.',
      correctedValue: 'Build a scheduling app.',
      bookingValue: 'Customers will send booking requests by email.',
    },
    {
      name: 'Hinglish',
      language: 'hinglish' as const,
      answer:
        'Customers email se booking requests bhejenge. Booking website ko scheduling app mein badalna hai.',
      correctionQuotation:
        'Booking website ko scheduling app mein badalna hai.',
      correctedValue: 'Scheduling app banana hai.',
      bookingValue: 'Customers email se booking requests bhejenge.',
    },
  ])(
    'applies an actual old-to-new correction in $name using relevant answer evidence',
    async ({
      language,
      answer,
      correctionQuotation,
      correctedValue,
      bookingValue,
    }) => {
      requestStructuredJsonCompletionMock.mockResolvedValue({
        requirements: [
          {
            ...firstLlmResponse.requirements[0],
            statement: bookingValue,
            evidenceReferences: [
              {
                source: 'client_answer',
                clientAnswerId: 'client-answer-2',
                quotation: bookingValue,
              },
            ],
          },
          {
            category: 'project_overview',
            kind: 'requirement',
            basis: 'explicit_requirement',
            statement: correctedValue,
            status: 'confirmed',
            operation: 'correct',
            targetRequirementId: 'requirement-project',
            evidenceReferences: [
              {
                source: 'client_answer',
                clientAnswerId: 'client-answer-2',
                quotation: correctionQuotation,
              },
            ],
            suggestedClarificationQuestion: null,
          },
        ],
      });
      const analysis = { ...createAnalysis(), language };
      const started = await advanceInterview(startRequest(analysis));
      const result = await advanceInterview(
        answerRequest(analysis, started.snapshot, answer),
      );

      expect(
        result.analysis.requirements.find(
          ({ id }) => id === 'requirement-project',
        ),
      ).toMatchObject({
        id: 'requirement-project',
        status: 'confirmed',
        value: correctedValue,
        evidence: [
          {
            source: 'client_answer',
            clientAnswerId: 'client-answer-2',
            excerpt: correctionQuotation,
          },
        ],
      });
    },
  );

  it('keeps an unrelated same-category confirmed requirement unchanged', async () => {
    const unrelatedCorrection = 'Use email alerts instead of SMS.';
    requestStructuredJsonCompletionMock.mockResolvedValue({
      requirements: [
        firstLlmResponse.requirements[0],
        {
          category: 'scope',
          kind: 'requirement',
          basis: 'explicit_requirement',
          statement: 'Email alerts will replace SMS alerts.',
          status: 'confirmed',
          operation: 'correct',
          targetRequirementId: 'requirement-scope',
          evidenceReferences: [
            {
              source: 'client_answer',
              clientAnswerId: 'client-answer-2',
              quotation: unrelatedCorrection,
            },
          ],
          suggestedClarificationQuestion: null,
        },
      ],
    });
    const analysis = createAnalysis();
    const originalScope = analysis.requirements.find(
      ({ id }) => id === 'requirement-scope',
    );
    const started = await advanceInterview(startRequest(analysis));
    const result = await advanceInterview(
      answerRequest(
        analysis,
        started.snapshot,
        `Customers will send booking requests by email. ${unrelatedCorrection}`,
      ),
    );

    expect(
      result.analysis.requirements.find(({ id }) => id === 'requirement-scope'),
    ).toEqual(originalScope);
  });

  it('rejects an ineffective adaptive response without advancing state', async () => {
    requestStructuredJsonCompletionMock.mockResolvedValue({ requirements: [] });
    const analysis = createAnalysis();
    const started = await advanceInterview(startRequest(analysis));
    const request = answerRequest(
      analysis,
      started.snapshot,
      'I am not sure yet.',
    );
    const originalRequest = structuredClone(request);

    await expect(advanceInterview(request)).rejects.toMatchObject({
      code: 'INEFFECTIVE_RESPONSE',
      message:
        'The AI service returned an ineffective adaptive clarification response',
    });
    expect(request).toEqual(originalRequest);
    expect(request.snapshot).toMatchObject({
      revision: 1,
      askedDecisions: [
        {
          requirementId: 'requirement-booking-method',
          askedAtRevision: 1,
        },
      ],
    });
  });

  it('keeps an ambiguous active decision unresolved with a distinct follow-up', async () => {
    const answer = 'I am not sure which booking method to use yet.';
    const followUpQuestion =
      'Should booking requests be sent by email or phone?';
    requestStructuredJsonCompletionMock.mockResolvedValue({
      requirements: [
        {
          category: 'functionality',
          kind: 'requirement',
          basis: 'unresolved_decision',
          statement: 'The booking method is still undecided.',
          status: 'unclear',
          operation: 'resolve',
          targetRequirementId: 'requirement-booking-method',
          evidenceReferences: [
            {
              source: 'client_answer',
              clientAnswerId: 'client-answer-2',
              quotation: answer,
            },
          ],
          suggestedClarificationQuestion: {
            ...clarificationSuggestion,
            question: followUpQuestion,
          },
        },
      ],
    });
    const analysis = createAnalysis();
    const started = await advanceInterview(startRequest(analysis));
    const result = await advanceInterview(
      answerRequest(analysis, started.snapshot, answer),
    );

    expect(
      result.analysis.requirements.find(
        ({ id }) => id === 'requirement-booking-method',
      ),
    ).toMatchObject({ status: 'unclear' });
    expect(result.snapshot).toMatchObject({
      phase: 'asking',
      activeRequirementId: 'requirement-booking-method',
    });
    expect(
      result.analysis.clarificationQuestions.find(
        ({ id }) => id === result.snapshot.activeQuestionId,
      )?.question,
    ).toBe(followUpQuestion);
  });

  it('rejects duplicate operations for one requirement without advancing state', async () => {
    requestStructuredJsonCompletionMock.mockResolvedValue({
      requirements: [
        firstLlmResponse.requirements[0],
        {
          ...firstLlmResponse.requirements[0],
          statement: 'Customers will send booking requests by phone.',
          evidenceReferences: [
            {
              source: 'client_answer',
              clientAnswerId: 'client-answer-2',
              quotation: 'Customers will send booking requests by phone.',
            },
          ],
        },
      ],
    });
    const analysis = createAnalysis();
    const started = await advanceInterview(startRequest(analysis));
    const request = answerRequest(
      analysis,
      started.snapshot,
      'Customers will send booking requests by email. Customers will send booking requests by phone.',
    );
    const originalRequest = structuredClone(request);

    await expect(advanceInterview(request)).rejects.toMatchObject({
      code: 'MALFORMED_RESPONSE',
    });
    expect(request).toEqual(originalRequest);
  });

  it('applies a longer multi-sentence first interview answer containing an exclusion or correction on the active decision instead of returning 422', async () => {
    const longAnswer =
      'Do not include user accounts right now. Customers will submit booking enquiries online and receive an automated email response directly from our team.';
    const analysis: AnalyzeResponse = {
      ...buildStructuredBrief({
        originalRequest,
        requirements: [
          ...requirements.slice(0, 4),
          {
            id: 'requirement-booking-method',
            category: 'functionality',
            label: 'Required functionality',
            status: 'unclear',
            value: 'Online booking enquiries are undecided.',
            evidence: [
              {
                source: 'original_request',
                excerpt: 'Build a booking website.',
                startIndex: 0,
                endIndex: 'Build a booking website.'.length,
              },
            ],
          },
          ...requirements.slice(5),
        ],
        exclusionRequirementIds: [],
      }),
      clarificationQuestions: [bookingQuestion, detailsQuestion],
    };
    requestStructuredJsonCompletionMock.mockResolvedValue({
      requirements: [
        {
          category: 'functionality',
          kind: 'requirement',
          basis: 'explicit_requirement',
          statement:
            'Customers will submit booking enquiries online and receive an automated email response.',
          status: 'confirmed',
          operation: 'correct',
          targetRequirementId: 'requirement-booking-method',
          evidenceReferences: [
            {
              source: 'client_answer',
              clientAnswerId: 'client-answer-2',
              quotation:
                'Customers will submit booking enquiries online and receive an automated email response directly from our team.',
            },
          ],
          suggestedClarificationQuestion: null,
        },
        {
          category: 'scope',
          kind: 'exclusion',
          basis: 'explicit_exclusion',
          statement: 'User accounts are excluded.',
          status: 'confirmed',
          operation: 'discover',
          targetRequirementId: null,
          evidenceReferences: [
            {
              source: 'client_answer',
              clientAnswerId: 'client-answer-2',
              quotation: 'Do not include user accounts right now.',
            },
          ],
          suggestedClarificationQuestion: null,
        },
      ],
    });

    const started = await advanceInterview(startRequest(analysis));
    const result = await advanceInterview(
      answerRequest(analysis, started.snapshot, longAnswer),
    );

    expect(
      result.analysis.requirements.find(
        ({ id }) => id === 'requirement-booking-method',
      ),
    ).toMatchObject({
      status: 'confirmed',
      value:
        'Customers will submit booking enquiries online and receive an automated email response.',
    });
    expect(result.snapshot.answerHistory).toContainEqual(
      expect.objectContaining({ answer: longAnswer }),
    );
  });

  it('applies a single-sentence budget answer containing an em-dash exclusion clause without returning 422', async () => {
    const budgetAnswer =
      'Keep costs closer to ₹30,000 for the initial release — do not include extra online payment integrations or custom animations unless approved separately.';
    const analysis: AnalyzeResponse = {
      ...buildStructuredBrief({
        originalRequest,
        requirements: [
          ...requirements.slice(0, 4),
          {
            id: 'requirement-booking-method',
            category: 'budget',
            label: 'Project budget',
            status: 'unclear',
            value: 'Budget is ₹30,000, or maybe ₹45,000 if needed.',
            evidence: [
              {
                source: 'original_request',
                excerpt: 'Build a booking website.',
                startIndex: 0,
                endIndex: 'Build a booking website.'.length,
              },
            ],
          },
          ...requirements.slice(5),
        ],
        exclusionRequirementIds: [],
      }),
      clarificationQuestions: [bookingQuestion, detailsQuestion],
    };
    requestStructuredJsonCompletionMock.mockResolvedValue({
      requirements: [
        {
          category: 'budget',
          kind: 'requirement',
          basis: 'explicit_requirement',
          statement:
            'The approved project budget is ₹30,000 for the initial release.',
          status: 'confirmed',
          operation: 'resolve',
          targetRequirementId: 'requirement-booking-method',
          evidenceReferences: [
            {
              source: 'client_answer',
              clientAnswerId: 'client-answer-2',
              quotation: 'Keep costs closer to ₹30,000 for the initial release',
            },
          ],
          suggestedClarificationQuestion: null,
        },
      ],
    });

    const started = await advanceInterview(startRequest(analysis));
    const result = await advanceInterview(
      answerRequest(analysis, started.snapshot, budgetAnswer),
    );

    expect(
      result.analysis.requirements.find(
        ({ id }) => id === 'requirement-booking-method',
      ),
    ).toMatchObject({
      status: 'confirmed',
      value: 'The approved project budget is ₹30,000 for the initial release.',
    });
  });
});
