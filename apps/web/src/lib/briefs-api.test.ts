import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  advanceInterview,
  analyzeBrief,
  approveAcceptanceCriteria,
  applyScopeProposal,
  assessProjectReadiness,
  BriefsApiError,
  clarifyBrief,
  MAX_REQUEST_LENGTH,
  negotiateScope,
  type AnalyzeResponse,
  type InterviewNextRequest,
  type InterviewNextResponse,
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

const scopeAnalysis: AnalyzeResponse = {
  ...validResponse,
  brief: {
    ...validResponse.brief,
    scope: { status: 'confirmed', value: 'Build a portfolio site.' },
  },
  requirements: [
    {
      id: 'requirement-1',
      category: 'scope',
      label: 'Project scope',
      status: 'confirmed',
      value: 'Build a portfolio site.',
      evidence: [
        {
          source: 'original_request',
          excerpt: 'Build a portfolio site.',
          startIndex: 2,
          endIndex: 25,
        },
      ],
    },
  ],
  deliverables: [
    {
      id: 'deliverable-1',
      name: 'Portfolio site',
      description: 'Build a portfolio site.',
      requirementIds: ['requirement-1'],
    },
  ],
  clarificationQuestions: [],
};

const scopeNegotiation = {
  analysisFingerprint: '0'.repeat(64),
  findings: [
    {
      id: 'missing-budget',
      type: 'missing_information' as const,
      field: 'budget' as const,
      status: 'missing' as const,
    },
  ],
  proposals: [
    {
      id: 'proposal-1',
      title: 'Core launch',
      summary: 'Keep the confirmed work essential.',
      priorities: [
        { requirementId: 'requirement-1', priority: 'essential' as const },
      ],
      tradeoffs: [
        {
          benefit: 'Keeps the scope focused.',
          compromise: 'Other ideas remain open.',
        },
      ],
    },
  ],
};

const readinessAssessment = {
  analysisFingerprint: '2'.repeat(64),
  status: 'needs_acceptance_review' as const,
  unresolvedDecisions: [],
  acceptanceCriteria: [
    {
      id: 'acceptance-1-1',
      deliverableId: 'deliverable-1',
      statement: 'The portfolio site opens successfully.',
    },
  ],
  acceptanceCriteriaApproved: false,
};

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

describe('advanceInterview', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const existingAnswer = {
    id: 'client-answer-1',
    questionId: 'question-earlier',
    question: 'Who will use it?',
    status: 'answered' as const,
    answer: 'Small businesses.',
  };
  const request = {
    previousAnalysis: validResponse,
    snapshot: null,
    expectedRevision: 0,
    action: { type: 'start', answerHistory: [existingAnswer] },
  } satisfies InterviewNextRequest;
  const response = {
    analysis: validResponse,
    snapshot: {
      phase: 'asking',
      revision: 1,
      activeRequirementId: 'requirement-1',
      activeQuestionId: 'question-1',
      askedDecisions: [{ requirementId: 'requirement-1', askedAtRevision: 1 }],
      skippedDecisions: [],
      answerHistory: [existingAnswer],
    },
  } satisfies InterviewNextResponse;

  it('validates a successful transition and preserves existing answer history', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(response));
    vi.stubGlobal('fetch', fetchMock);

    await expect(advanceInterview(request)).resolves.toEqual(response);
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual(
      request,
    );
    expect(response.snapshot.answerHistory).toEqual([existingAnswer]);
  });

  it('rejects an invalid transition before sending it', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      advanceInterview({
        ...request,
        action: {
          type: 'answer',
          requirementId: 'requirement-1',
          response: {
            questionId: 'question-1',
            question: 'What is in scope?',
            status: 'answered',
            answer: 'Five pages.',
          },
        },
      }),
    ).rejects.toMatchObject({ kind: 'invalid-request' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('can retry the unchanged request after a network failure', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(jsonResponse(response));
    vi.stubGlobal('fetch', fetchMock);

    await expect(advanceInterview(request)).rejects.toMatchObject({
      kind: 'network',
    });
    await expect(advanceInterview(request)).resolves.toEqual(response);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual(
      JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string),
    );
  });

  it.each([
    {
      status: 409,
      code: 'INTERVIEW_REVISION_CONFLICT',
      kind: 'revision-conflict',
    },
    {
      status: 422,
      code: 'INTERVIEW_ANSWER_NOT_APPLIED',
      kind: 'interview-answer',
    },
    { status: 429, code: 'RATE_LIMITED', kind: 'rate-limit' },
  ])('maps $code responses to $kind', async ({ status, code, kind }) => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          jsonResponse(
            { error: { code, message: 'Safe retry guidance.' } },
            status,
          ),
        ),
    );

    await expect(advanceInterview(request)).rejects.toMatchObject({ kind });
  });
});

describe('scope negotiation API', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('generates validated scope options from the current analysis', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(scopeNegotiation));
    vi.stubGlobal('fetch', fetchMock);

    await expect(negotiateScope(scopeAnalysis)).resolves.toEqual(
      scopeNegotiation,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      analysis: scopeAnalysis,
    });
  });

  it('applies an explicitly selected proposal', async () => {
    const approvedAnalysis: AnalyzeResponse = {
      ...scopeAnalysis,
      brief: {
        ...scopeAnalysis.brief,
        scope: {
          status: 'confirmed',
          value: 'Essential:\n- Build a portfolio site.',
        },
      },
      scopeOverlay: {
        proposalId: 'proposal-1',
        proposalTitle: 'Core launch',
        analysisFingerprint: '1'.repeat(64),
        priorities: scopeNegotiation.proposals[0]?.priorities ?? [],
      },
    };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ analysis: approvedAnalysis }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      applyScopeProposal({
        analysis: scopeAnalysis,
        negotiation: scopeNegotiation,
        action: { type: 'approve', proposalId: 'proposal-1' },
      }),
    ).resolves.toEqual({ analysis: approvedAnalysis });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('maps stale proposals to a distinct recoverable error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse(
          {
            error: {
              code: 'SCOPE_PROPOSAL_STALE',
              message: 'Create new options and try again.',
            },
          },
          409,
        ),
      ),
    );

    await expect(
      applyScopeProposal({
        analysis: scopeAnalysis,
        negotiation: scopeNegotiation,
        action: { type: 'approve', proposalId: 'proposal-1' },
      }),
    ).rejects.toMatchObject({
      kind: 'stale-scope',
      message: 'Create new options and try again.',
    } satisfies Partial<BriefsApiError>);
  });

  it('can retry generation with the same analysis after a network failure', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(jsonResponse(scopeNegotiation));
    vi.stubGlobal('fetch', fetchMock);

    await expect(negotiateScope(scopeAnalysis)).rejects.toMatchObject({
      kind: 'network',
    });
    await expect(negotiateScope(scopeAnalysis)).resolves.toEqual(
      scopeNegotiation,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      fetchMock.mock.calls[1]?.[1]?.body,
    );
  });
});

describe('project readiness API', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('generates a validated readiness assessment', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(readinessAssessment));
    vi.stubGlobal('fetch', fetchMock);

    await expect(assessProjectReadiness(scopeAnalysis)).resolves.toEqual(
      readinessAssessment,
    );
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      analysis: scopeAnalysis,
    });
  });

  it('approves edited criteria explicitly', async () => {
    const editedCriteria = readinessAssessment.acceptanceCriteria.map(
      (criterion) => ({
        ...criterion,
        statement: 'The portfolio site opens in a supported browser.',
      }),
    );
    const approvedAnalysis: AnalyzeResponse = {
      ...scopeAnalysis,
      readinessOverlay: {
        analysisFingerprint: readinessAssessment.analysisFingerprint,
        criteria: editedCriteria,
      },
    };
    const approvedAssessment = {
      ...readinessAssessment,
      status: 'ready_to_start' as const,
      acceptanceCriteria: editedCriteria,
      acceptanceCriteriaApproved: true,
    };
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        analysis: approvedAnalysis,
        assessment: approvedAssessment,
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      approveAcceptanceCriteria({
        analysis: scopeAnalysis,
        assessment: readinessAssessment,
        criteria: editedCriteria,
        action: { type: 'approve' },
      }),
    ).resolves.toEqual({
      analysis: approvedAnalysis,
      assessment: approvedAssessment,
    });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('maps stale approval to a recoverable readiness error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse(
          {
            error: {
              code: 'READINESS_ASSESSMENT_STALE',
              message: 'Check readiness again.',
            },
          },
          409,
        ),
      ),
    );

    await expect(
      approveAcceptanceCriteria({
        analysis: scopeAnalysis,
        assessment: readinessAssessment,
        criteria: readinessAssessment.acceptanceCriteria,
        action: { type: 'approve' },
      }),
    ).rejects.toMatchObject({
      kind: 'stale-readiness',
      message: 'Check readiness again.',
    } satisfies Partial<BriefsApiError>);
  });

  it('retries with unchanged analysis after a network failure', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(jsonResponse(readinessAssessment));
    vi.stubGlobal('fetch', fetchMock);

    await expect(assessProjectReadiness(scopeAnalysis)).rejects.toMatchObject({
      kind: 'network',
    });
    await expect(assessProjectReadiness(scopeAnalysis)).resolves.toEqual(
      readinessAssessment,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      fetchMock.mock.calls[1]?.[1]?.body,
    );
  });
});
