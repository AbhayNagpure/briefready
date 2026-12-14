import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

const requestStructuredJsonCompletionMock = vi.hoisted(() => vi.fn());

vi.mock('./integrations/structured-completion.js', async (importOriginal) => {
  const integration =
    await importOriginal<
      typeof import('./integrations/structured-completion.js')
    >();

  return {
    ...integration,
    requestStructuredJsonCompletion: requestStructuredJsonCompletionMock,
  };
});

import app from './app.js';
import { MAX_CLARIFICATION_HISTORY } from './contracts/http/clarify.js';
import { apiErrorResponseSchema } from './contracts/http/errors.js';
import {
  interviewNextResponseSchema,
  type InterviewNextResponse,
} from './contracts/http/interview.js';
import { StructuredCompletionError as GroqIntegrationError } from './integrations/structured-completion.js';
import { buildStructuredBrief } from './modules/briefs/brief-builder.service.js';

const originalRequest = 'Build a booking website.';
const previousAnalysis = buildStructuredBrief({
  originalRequest,
  exclusionRequirementIds: [],
  requirements: [
    {
      id: 'requirement-project',
      category: 'project_overview',
      label: 'Project overview',
      status: 'confirmed',
      value: originalRequest,
      evidence: [
        {
          source: 'original_request',
          excerpt: originalRequest,
          startIndex: 0,
          endIndex: originalRequest.length,
        },
      ],
    },
  ],
});

const startRequest = {
  previousAnalysis,
  snapshot: null,
  expectedRevision: 0,
  action: { type: 'start', answerHistory: [] },
} as const;

const postInterview = (baseUrl: string, body: unknown) =>
  fetch(`${baseUrl}/api/briefs/interview/next`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const activeQuestionFor = (result: InterviewNextResponse) => {
  const question = result.analysis.clarificationQuestions.find(
    ({ id }) => id === result.snapshot.activeQuestionId,
  );
  if (
    question === undefined ||
    result.snapshot.activeRequirementId === null ||
    result.snapshot.activeQuestionId === null
  ) {
    throw new Error('Expected an active interview question');
  }

  return {
    question,
    requirementId: result.snapshot.activeRequirementId,
  };
};

describe('POST /api/briefs/interview/next', () => {
  let server: ReturnType<typeof app.listen>;
  let baseUrl: string;

  beforeAll(async () => {
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('Test server did not bind to a TCP port');
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  );

  beforeEach(() => {
    requestStructuredJsonCompletionMock.mockReset();
  });

  const startInterview = async (): Promise<InterviewNextResponse> => {
    const response = await postInterview(baseUrl, startRequest);
    expect(response.status).toBe(200);
    return interviewNextResponseSchema.parse(await response.json());
  };

  it('starts and skips an interview through validated transitions', async () => {
    const started = await startInterview();
    const { question, requirementId } = activeQuestionFor(started);

    expect(started.snapshot).toMatchObject({ phase: 'asking', revision: 1 });

    const response = await postInterview(baseUrl, {
      previousAnalysis: started.analysis,
      snapshot: started.snapshot,
      expectedRevision: started.snapshot.revision,
      action: {
        type: 'skip',
        requirementId,
        response: {
          questionId: question.id,
          question: question.question,
          status: 'skipped',
        },
      },
    });
    const body = interviewNextResponseSchema.parse(await response.json());

    expect(response.status).toBe(200);
    expect(body.snapshot.revision).toBe(2);
    expect(body.snapshot.skippedDecisions).toContainEqual(
      expect.objectContaining({ requirementId }),
    );
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });

  it('returns the review state when resume has no eligible questions', async () => {
    const responseToStart = await postInterview(baseUrl, {
      ...startRequest,
      previousAnalysis: {
        ...startRequest.previousAnalysis,
        clarificationQuestions: [],
      },
    });
    expect(responseToStart.status).toBe(200);
    const started = interviewNextResponseSchema.parse(
      await responseToStart.json(),
    );
    expect(started.snapshot.phase).toBe('reviewing');

    const response = await postInterview(baseUrl, {
      previousAnalysis: started.analysis,
      snapshot: started.snapshot,
      expectedRevision: started.snapshot.revision,
      action: { type: 'resume' },
    });
    const rawBody = await response.json();
    expect(response.status, JSON.stringify(rawBody)).toBe(200);
    const body = interviewNextResponseSchema.parse(rawBody);

    expect(body.snapshot).toMatchObject({
      phase: 'reviewing',
      revision: started.snapshot.revision + 1,
      activeRequirementId: null,
      activeQuestionId: null,
    });
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });

  it('returns validation details for an invalid request body', async () => {
    const response = await postInterview(baseUrl, {});
    const body = apiErrorResponseSchema.parse(await response.json());

    expect(response.status).toBe(400);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details).not.toHaveLength(0);
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });

  it('maps an invalid state transition to a sanitized conflict response', async () => {
    const started = await startInterview();
    const { question, requirementId } = activeQuestionFor(started);
    const answerHistory = Array.from(
      { length: MAX_CLARIFICATION_HISTORY },
      (_, index) => ({
        id: `client-answer-${index + 1}`,
        questionId: `question-history-${index + 1}`,
        question: `Earlier question ${index + 1}`,
        status: 'answered' as const,
        answer: `Earlier answer ${index + 1}`,
      }),
    );
    const response = await postInterview(baseUrl, {
      previousAnalysis: started.analysis,
      snapshot: { ...started.snapshot, answerHistory },
      expectedRevision: started.snapshot.revision,
      action: {
        type: 'answer',
        requirementId,
        response: {
          questionId: question.id,
          question: question.question,
          status: 'answered',
          answer: 'Use email for booking requests.',
        },
      },
    });
    const body = apiErrorResponseSchema.parse(await response.json());

    expect(response.status).toBe(409);
    expect(body).toEqual({
      error: {
        code: 'INVALID_INTERVIEW_TRANSITION',
        message: 'That action is not allowed for the current interview state.',
      },
    });
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });

  it('maps revision overflow without calling the provider', async () => {
    const started = await startInterview();
    const { question, requirementId } = activeQuestionFor(started);
    const snapshot = {
      ...started.snapshot,
      revision: Number.MAX_SAFE_INTEGER,
      askedDecisions: started.snapshot.askedDecisions.map((decision) => ({
        ...decision,
        askedAtRevision: Number.MAX_SAFE_INTEGER,
      })),
    };
    const response = await postInterview(baseUrl, {
      previousAnalysis: started.analysis,
      snapshot,
      expectedRevision: Number.MAX_SAFE_INTEGER,
      action: {
        type: 'answer',
        requirementId,
        response: {
          questionId: question.id,
          question: question.question,
          status: 'answered',
          answer: 'Use email for booking requests.',
        },
      },
    });
    const body = apiErrorResponseSchema.parse(await response.json());

    expect(response.status).toBe(409);
    expect(body.error.code).toBe('INTERVIEW_REVISION_CONFLICT');
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });

  it('maps an expected-revision mismatch to a conflict response', async () => {
    const started = await startInterview();
    const response = await postInterview(baseUrl, {
      previousAnalysis: started.analysis,
      snapshot: started.snapshot,
      expectedRevision: 0,
      action: { type: 'finish' },
    });
    const body = apiErrorResponseSchema.parse(await response.json());

    expect(response.status).toBe(409);
    expect(body.error.code).toBe('INTERVIEW_REVISION_CONFLICT');
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });

  it('returns a sanitized provider failure without exposing internal details', async () => {
    const started = await startInterview();
    const { question, requirementId } = activeQuestionFor(started);
    requestStructuredJsonCompletionMock.mockRejectedValue(
      new GroqIntegrationError('PROVIDER_UNAVAILABLE', 'Sensitive detail'),
    );

    const response = await postInterview(baseUrl, {
      previousAnalysis: started.analysis,
      snapshot: started.snapshot,
      expectedRevision: started.snapshot.revision,
      action: {
        type: 'answer',
        requirementId,
        response: {
          questionId: question.id,
          question: question.question,
          status: 'answered',
          answer: 'Use email for booking requests.',
        },
      },
    });
    const body = apiErrorResponseSchema.parse(await response.json());

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: {
        code: 'UPSTREAM_UNAVAILABLE',
        message:
          'The AI service is temporarily unavailable. Please try again shortly.',
      },
    });
    expect(JSON.stringify(body)).not.toContain('Sensitive detail');
  });

  it('returns an actionable error when a discovery does not update the active decision', async () => {
    const started = await startInterview();
    const { question, requirementId } = activeQuestionFor(started);
    const activeRequirement = started.analysis.requirements.find(
      ({ id }) => id === requirementId,
    );
    if (activeRequirement === undefined) {
      throw new Error('Expected the active requirement');
    }

    const answer = 'Customers will send booking requests by email.';
    requestStructuredJsonCompletionMock.mockResolvedValue({
      requirements: [
        {
          category: activeRequirement.category,
          kind: 'requirement',
          basis: 'explicit_requirement',
          statement: answer,
          status: 'confirmed',
          operation: 'discover',
          targetRequirementId: null,
          evidenceReferences: [
            {
              source: 'client_answer',
              clientAnswerId: 'client-answer-1',
              quotation: answer,
            },
          ],
          suggestedClarificationQuestion: null,
        },
      ],
    });

    const response = await postInterview(baseUrl, {
      previousAnalysis: started.analysis,
      snapshot: started.snapshot,
      expectedRevision: started.snapshot.revision,
      action: {
        type: 'answer',
        requirementId,
        response: {
          questionId: question.id,
          question: question.question,
          status: 'answered',
          answer,
        },
      },
    });
    const body = apiErrorResponseSchema.parse(await response.json());

    expect(response.status).toBe(422);
    expect(body).toEqual({
      error: {
        code: 'INTERVIEW_ANSWER_NOT_APPLIED',
        message:
          'We could not safely apply that answer to the current question. Add a little more detail and try again. Your brief is unchanged.',
      },
    });
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledOnce();
  });

  it('returns a 400 validation error instead of 500 when adaptive interview context exceeds the supported size', async () => {
    const started = await startInterview();
    const { question, requirementId } = activeQuestionFor(started);
    const oversizedAnswerHistory = Array.from({ length: 13 }, (_, index) => ({
      id: `client-answer-${index + 1}`,
      questionId: `question-history-${index + 1}`,
      question: `Earlier question ${index + 1}`,
      status: 'answered' as const,
      answer: `Detailed answer ${index + 1}: ${'x'.repeat(3_850)}`,
    }));

    const response = await postInterview(baseUrl, {
      previousAnalysis: started.analysis,
      snapshot: {
        ...started.snapshot,
        answerHistory: oversizedAnswerHistory,
      },
      expectedRevision: started.snapshot.revision,
      action: {
        type: 'answer',
        requirementId,
        response: {
          questionId: question.id,
          question: question.question,
          status: 'answered',
          answer: 'Use email for booking requests.',
        },
      },
    });
    const body = apiErrorResponseSchema.parse(await response.json());

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Adaptive interview context exceeds the supported size',
        details: [
          {
            path: ['snapshot', 'answerHistory'],
            message:
              'Combined brief details and interview answer history exceed the 48,000-character adaptive interview context limit.',
          },
        ],
      },
    });
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });
});
