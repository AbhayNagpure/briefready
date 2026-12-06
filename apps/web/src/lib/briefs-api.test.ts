import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  analyzeBrief,
  BriefsApiError,
  type AnalyzeResponse,
} from './briefs-api';

const missingBriefField = {
  status: 'missing',
  value: 'To be confirmed',
} as const;

const validResponse = {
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

    const result = await analyzeBrief(validResponse.originalRequest);

    expect(result).toEqual(validResponse);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      request: validResponse.originalRequest,
    });
  });

  it('rejects a successful response that violates the public contract', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ result: [] })),
    );

    await expect(analyzeBrief('Build a site.')).rejects.toMatchObject({
      kind: 'invalid-response',
    } satisfies Partial<BriefsApiError>);
  });

  it('reports rate limits without exposing provider details', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({}, 429)),
    );

    await expect(analyzeBrief('Build a site.')).rejects.toMatchObject({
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

    await expect(analyzeBrief('Build a site.')).rejects.toMatchObject({
      kind: 'server',
      message:
        'The analysis service is temporarily unavailable. Your request is still here, so you can retry shortly.',
    } satisfies Partial<BriefsApiError>);
  });

  it('returns a retryable error when the server cannot be reached', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed')),
    );

    await expect(analyzeBrief('Build a site.')).rejects.toMatchObject({
      kind: 'network',
      message:
        'BriefReady could not reach the server. Check your connection and try again.',
    } satisfies Partial<BriefsApiError>);
  });
});
