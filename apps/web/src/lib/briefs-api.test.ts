import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  analyzeBrief,
  BriefsApiError,
  clarifyBrief,
  MAX_REQUEST_LENGTH,
  type AnalyzeResponse,
} from './briefs-api';

const missingBriefField = {
  status: 'missing',
  value: 'To be confirmed',
} as const;

const validResponse = {
  language: 'english',
  originalRequest: '  Build a portfolio site.  ',
  brief: {
    projectName: missingBriefField,
    summary: missingBriefField,
    objectives: missingBriefField,
    targetAudience: missingBriefField,
    scope: missingBriefField,
    exclusions: missingBriefField,
    functionality: missingBriefField,
    design: missingBriefField,
    content: missingBriefField,
    responsibilities: missingBriefField,
    constraints: missingBriefField,
    timeline: missingBriefField,
    budget: missingBriefField,
    successCriteria: missingBriefField,
  },
  requirements: [
    {
      id: 'requirement-1',
      category: 'scope',
      label: 'Project scope',
      status: 'missing',
      value: 'To be confirmed',
    },
  ],
  deliverables: [],
  clarificationQuestions: [
    {
      id: 'question-1',
      question: 'What is in scope?',
      whyItMatters: 'This answer changes the work and cost.',
      suggestedAnswers: [],
      priority: 'high',
      requirementIds: ['requirement-1'],
    },
  ],
} satisfies AnalyzeResponse;

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

describe('analyzeBrief', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('preserves the submitted request and validates a successful response', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(validResponse));
    vi.stubGlobal('fetch', fetchMock);

    const result = await analyzeBrief(validResponse.originalRequest, 'english');

    expect(result).toEqual(validResponse);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      request: validResponse.originalRequest,
      language: 'english',
    });
  });

  it('accepts and preserves a request at exactly the maximum length', async () => {
    const request = ` ${'A'.repeat(MAX_REQUEST_LENGTH - 2)} `;
    const response = { ...validResponse, originalRequest: request };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(response));
    vi.stubGlobal('fetch', fetchMock);

    await expect(analyzeBrief(request, 'english')).resolves.toEqual(response);
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      request,
      language: 'english',
    });
    expect(request).toHaveLength(MAX_REQUEST_LENGTH);
  });

  it('rejects requests above the maximum length before sending them', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      analyzeBrief('A'.repeat(MAX_REQUEST_LENGTH + 1), 'english'),
    ).rejects.toMatchObject({
      kind: 'request-too-long',
      message: 'Request must be 30,000 characters or fewer.',
    } satisfies Partial<BriefsApiError>);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects whitespace-only requests before sending them', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);

    await expect(analyzeBrief(' \n\t ', 'english')).rejects.toMatchObject({
      kind: 'invalid-request',
    } satisfies Partial<BriefsApiError>);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a successful response that violates the public contract', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ result: [] })),
    );

    await expect(
      analyzeBrief('Build a site.', 'english'),
    ).rejects.toMatchObject({
      kind: 'invalid-response',
    } satisfies Partial<BriefsApiError>);
  });

  it('reports rate limits without exposing provider details', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({}, 429)),
    );

    await expect(
      analyzeBrief('Build a site.', 'english'),
    ).rejects.toMatchObject({
      kind: 'rate-limit',
      message:
        'Too many analysis requests were sent. Please wait a moment and try again.',
    } satisfies Partial<BriefsApiError>);
  });

  it('treats an empty server error as temporary unavailability', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(null, { status: 500 })),
    );

    await expect(
      analyzeBrief('Build a site.', 'english'),
    ).rejects.toMatchObject({
      kind: 'server',
      message:
        'The analysis service is temporarily unavailable. Your request is still here, so you can retry shortly.',
    } satisfies Partial<BriefsApiError>);
  });

  it('distinguishes provider rate limits from application rate limits', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse(
          {
            error: {
              code: 'UPSTREAM_RATE_LIMITED',
              message: 'The AI service is busy. Please wait and try again.',
            },
          },
          503,
        ),
      ),
    );

    await expect(
      analyzeBrief('Build a site.', 'english'),
    ).rejects.toMatchObject({
      kind: 'provider-rate-limit',
      message: 'The AI service is busy. Please wait and try again.',
    } satisfies Partial<BriefsApiError>);
  });

  it('returns a distinct timeout error with retry guidance', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse(
          {
            error: {
              code: 'UPSTREAM_TIMEOUT',
              message: 'The AI service took too long. Please try again.',
            },
          },
          504,
        ),
      ),
    );

    await expect(
      analyzeBrief('Build a site.', 'english'),
    ).rejects.toMatchObject({
      kind: 'timeout',
      message: 'The AI service took too long. Please try again.',
    } satisfies Partial<BriefsApiError>);
  });

  it('returns a retryable error when the server cannot be reached', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed')),
    );

    await expect(
      analyzeBrief('Build a site.', 'english'),
    ).rejects.toMatchObject({
      kind: 'network',
      message:
        'BriefReady could not reach the server. Check your connection and try again.',
    } satisfies Partial<BriefsApiError>);
  });
});

describe('clarifyBrief', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const request = {
    language: 'english' as const,
    originalRequest: validResponse.originalRequest,
    previousAnalysis: validResponse,
    previousAnswers: [],
    answers: [
      {
        questionId: 'question-1',
        question: 'What is in scope?',
        status: 'answered' as const,
        answer: 'The website needs five pages.',
      },
    ],
  };

  it('validates a clarification response and sends the complete stateless context', async () => {
    const response = {
      analysis: validResponse,
      answerHistory: [{ id: 'client-answer-1', ...request.answers[0] }],
    };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(response));
    vi.stubGlobal('fetch', fetchMock);

    await expect(clarifyBrief(request)).resolves.toEqual(response);
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual(
      request,
    );
  });

  it('supports clarification with a maximum-length original request', async () => {
    const originalRequest = ` ${'A'.repeat(MAX_REQUEST_LENGTH - 2)} `;
    const analysis = { ...validResponse, originalRequest };
    const longRequest = {
      ...request,
      originalRequest,
      previousAnalysis: analysis,
    };
    const response = {
      analysis,
      answerHistory: [{ id: 'client-answer-1', ...request.answers[0] }],
    };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(response));
    vi.stubGlobal('fetch', fetchMock);

    await expect(clarifyBrief(longRequest)).resolves.toEqual(response);
    expect(
      JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string).originalRequest,
    ).toBe(originalRequest);
  });

  it('rejects clarification above the request limit before sending it', async () => {
    const originalRequest = 'A'.repeat(MAX_REQUEST_LENGTH + 1);
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      clarifyBrief({
        ...request,
        originalRequest,
        previousAnalysis: { ...validResponse, originalRequest },
      }),
    ).rejects.toMatchObject({ kind: 'request-too-long' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports failure without supplying a replacement analysis', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline')),
    );

    await expect(clarifyBrief(request)).rejects.toMatchObject({
      kind: 'network',
      message:
        'BriefReady could not reach the server. Your draft and answers are unchanged.',
    } satisfies Partial<BriefsApiError>);
  });

  it('keeps server-side clarification failures specific to the existing draft', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({}, 503)),
    );

    await expect(clarifyBrief(request)).rejects.toMatchObject({
      kind: 'server',
      message:
        'The clarification service is temporarily unavailable. Your draft and answers are unchanged.',
    } satisfies Partial<BriefsApiError>);
  });
});
