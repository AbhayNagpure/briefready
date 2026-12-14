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
import { MAX_REQUEST_LENGTH } from './contracts/http/analyze.js';
import { clarifyResponseSchema } from './contracts/http/clarify.js';
import { StructuredCompletionError as GroqIntegrationError } from './integrations/structured-completion.js';
import { buildStructuredBrief } from './modules/briefs/brief-builder.service.js';

const originalRequest = 'Build a portfolio website.';
const previousAnalysis = buildStructuredBrief({
  originalRequest,
  exclusionRequirementIds: [],
  requirements: [
    {
      id: 'requirement-1',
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
const functionalityQuestion = previousAnalysis.clarificationQuestions.find(
  ({ requirementIds }) =>
    requirementIds.some((id) =>
      previousAnalysis.requirements.some(
        (requirement) =>
          requirement.id === id && requirement.category === 'functionality',
      ),
    ),
);

if (functionalityQuestion === undefined) {
  throw new Error('Expected a functionality question fixture');
}

const requestBody = {
  originalRequest,
  previousAnalysis,
  previousAnswers: [],
  answers: [
    {
      questionId: functionalityQuestion.id,
      question: functionalityQuestion.question,
      status: 'answered',
      answer: 'Visitors can submit a contact form.',
    },
  ],
} as const;

describe('POST /api/briefs/clarify', () => {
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

  it('returns a clarified analysis with answer-backed evidence', async () => {
    requestStructuredJsonCompletionMock.mockResolvedValue({
      requirements: [
        {
          category: 'functionality',
          kind: 'requirement',
          basis: 'explicit_requirement',
          statement: 'Visitors can submit a contact form.',
          status: 'confirmed',
          sourceQuotations: ['Visitors can submit a contact form.'],
          suggestedClarificationQuestion: null,
        },
      ],
    });

    const response = await fetch(`${baseUrl}/api/briefs/clarify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(requestBody),
    });
    const body: unknown = await response.json();
    const parsed = clarifyResponseSchema.parse(body);

    expect(response.status).toBe(200);
    expect(parsed.analysis.originalRequest).toBe(originalRequest);
    expect(parsed.analysis.requirements).toContainEqual(
      expect.objectContaining({
        category: 'functionality',
        status: 'confirmed',
        evidence: [
          expect.objectContaining({
            source: 'client_answer',
            clientAnswerId: 'client-answer-1',
          }),
        ],
      }),
    );
  });

  it('rejects a mismatched original request before provider access', async () => {
    const response = await fetch(`${baseUrl}/api/briefs/clarify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...requestBody, originalRequest: 'Changed.' }),
    });

    expect(response.status).toBe(400);
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });

  it('preserves a maximum-length request through guided clarification', async () => {
    const longOriginalRequest = ` ${'A'.repeat(MAX_REQUEST_LENGTH - 2)} `;
    const longAnalysis = {
      ...previousAnalysis,
      originalRequest: longOriginalRequest,
    };
    const response = await fetch(`${baseUrl}/api/briefs/clarify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        ...requestBody,
        originalRequest: longOriginalRequest,
        previousAnalysis: longAnalysis,
        answers: [
          {
            questionId: functionalityQuestion.id,
            question: functionalityQuestion.question,
            status: 'skipped',
          },
        ],
      }),
    });
    const body = clarifyResponseSchema.parse(await response.json());

    expect(response.status).toBe(200);
    expect(body.analysis.originalRequest).toBe(longOriginalRequest);
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });

  it('returns a sanitized provider failure', async () => {
    requestStructuredJsonCompletionMock.mockRejectedValue(
      new GroqIntegrationError('RATE_LIMIT_ERROR', 'Sensitive detail'),
    );

    const response = await fetch(`${baseUrl}/api/briefs/clarify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(requestBody),
    });
    const body: unknown = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: {
        code: 'UPSTREAM_RATE_LIMITED',
        message: 'The AI service is busy. Please wait briefly and try again.',
      },
    });
    expect(JSON.stringify(body)).not.toContain('Sensitive detail');
  });

  it('recovers cleanly on POST /api/briefs/clarify when the second extraction attempt passes validation', async () => {
    const firstInvalid = {
      requirements: [
        {
          category: 'functionality',
          kind: 'requirement',
          basis: 'explicit_requirement',
          statement: 'Visitors can submit a contact form.',
          status: 'confirmed',
          sourceQuotations: [],
          suggestedClarificationQuestion: null,
        },
      ],
    };
    const secondValid = {
      requirements: [
        {
          ...firstInvalid.requirements[0],
          sourceQuotations: ['Visitors can submit a contact form.'],
        },
      ],
    };
    requestStructuredJsonCompletionMock
      .mockResolvedValueOnce(firstInvalid)
      .mockResolvedValueOnce(secondValid);

    const response = await fetch(`${baseUrl}/api/briefs/clarify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(requestBody),
    });
    const body = clarifyResponseSchema.parse(await response.json());

    expect(response.status).toBe(200);
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledTimes(2);
    expect(body.analysis.requirements).toContainEqual(
      expect.objectContaining({
        category: 'functionality',
        status: 'confirmed',
      }),
    );
  });

  it('returns HTTP 502 after bounded clarification recovery fails twice', async () => {
    requestStructuredJsonCompletionMock.mockResolvedValue({ requirements: [] });

    const response = await fetch(`${baseUrl}/api/briefs/clarify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(requestBody),
    });
    const body: unknown = await response.json();

    expect(response.status).toBe(502);
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledTimes(2);
    expect(body).toEqual({
      error: {
        code: 'UPSTREAM_UNAVAILABLE',
        message:
          'The AI service returned an unusable response. Please try again.',
      },
    });
  });
});
