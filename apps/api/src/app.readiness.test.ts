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
import type { AnalyzeResponse } from './contracts/http/analyze.js';
import { TO_BE_CONFIRMED } from './contracts/http/common.js';
import { apiErrorResponseSchema } from './contracts/http/errors.js';
import {
  readinessApprovalResponseSchema,
  readinessResponseSchema,
} from './contracts/http/readiness.js';
import { StructuredCompletionError as GroqIntegrationError } from './integrations/structured-completion.js';

const missingField = {
  status: 'missing' as const,
  value: TO_BE_CONFIRMED,
};

const analysisFixture = (): AnalyzeResponse => ({
  language: 'english',
  originalRequest: 'Build a portfolio website.',
  brief: {
    projectName: missingField,
    summary: { status: 'confirmed', value: 'Build a portfolio website.' },
    objectives: missingField,
    targetAudience: missingField,
    scope: { status: 'confirmed', value: 'Build a portfolio website.' },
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
      id: 'requirement-website',
      category: 'scope',
      label: 'Portfolio website',
      status: 'confirmed',
      value: 'Build a portfolio website.',
      evidence: [
        {
          source: 'original_request',
          excerpt: 'portfolio website',
          startIndex: 8,
          endIndex: 25,
        },
      ],
    },
    {
      id: 'requirement-audience',
      category: 'target_audience',
      label: 'Target audience',
      status: 'missing',
      value: TO_BE_CONFIRMED,
    },
  ],
  deliverables: [
    {
      id: 'deliverable-website',
      name: 'Portfolio website',
      description: 'Build a portfolio website.',
      requirementIds: ['requirement-website'],
    },
  ],
  clarificationQuestions: [
    {
      id: 'question-audience',
      question: 'Who should use the website?',
      whyItMatters: 'The audience affects project decisions.',
      suggestedAnswers: [],
      priority: 'high',
      requirementIds: ['requirement-audience'],
    },
  ],
});

const providerResponse = {
  deliverables: [
    {
      deliverableId: 'deliverable-website',
      criteria: [
        {
          statement: 'The portfolio website opens successfully.',
          requirementIds: ['requirement-website'],
        },
      ],
    },
  ],
};

const postJson = (baseUrl: string, path: string, body: unknown) =>
  fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('project readiness API', () => {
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

  const assess = async (analysis: AnalyzeResponse) => {
    requestStructuredJsonCompletionMock.mockResolvedValue(providerResponse);
    const response = await postJson(baseUrl, '/api/briefs/readiness', {
      analysis,
    });
    expect(response.status).toBe(200);
    return readinessResponseSchema.parse(await response.json());
  };

  it('generates and approves edited criteria without changing evidence', async () => {
    const analysis = analysisFixture();
    const originalRequirements = structuredClone(analysis.requirements);
    const assessment = await assess(analysis);
    expect(assessment.status).toBe('blocked');
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledOnce();

    const criteria = assessment.acceptanceCriteria.map((criterion) => ({
      ...criterion,
      statement: 'The portfolio website opens in a supported browser.',
    }));
    const response = await postJson(baseUrl, '/api/briefs/readiness/approve', {
      analysis,
      assessment,
      criteria,
      action: { type: 'approve' },
    });
    const result = readinessApprovalResponseSchema.parse(await response.json());

    expect(response.status).toBe(200);
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledOnce();
    expect(result.assessment).toMatchObject({
      status: 'blocked',
      acceptanceCriteriaApproved: true,
      acceptanceCriteria: criteria,
    });
    expect(result.analysis.requirements).toEqual(originalRequirements);
  });

  it('rejects stale approval with zero additional provider calls', async () => {
    const analysis = analysisFixture();
    const assessment = await assess(analysis);
    const changed = structuredClone(analysis);
    const website = changed.requirements[0];
    if (website?.status !== 'confirmed') {
      throw new Error('Fixture must begin with a confirmed requirement');
    }
    website.value = 'Build a responsive portfolio website.';
    requestStructuredJsonCompletionMock.mockClear();

    const response = await postJson(baseUrl, '/api/briefs/readiness/approve', {
      analysis: changed,
      assessment,
      criteria: assessment.acceptanceCriteria,
      action: { type: 'approve' },
    });
    const body = apiErrorResponseSchema.parse(await response.json());

    expect(response.status).toBe(409);
    expect(body.error.code).toBe('READINESS_ASSESSMENT_STALE');
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });

  it('returns a sanitized provider failure', async () => {
    requestStructuredJsonCompletionMock.mockRejectedValue(
      new GroqIntegrationError(
        'PROVIDER_UNAVAILABLE',
        'Private provider diagnostic',
      ),
    );

    const response = await postJson(baseUrl, '/api/briefs/readiness', {
      analysis: analysisFixture(),
    });
    const body = apiErrorResponseSchema.parse(await response.json());

    expect(response.status).toBe(503);
    expect(body.error).toEqual({
      code: 'UPSTREAM_UNAVAILABLE',
      message:
        'The AI service is temporarily unavailable. Please try again shortly.',
    });
  });

  it('rejects malformed readiness requests before inference', async () => {
    const response = await postJson(baseUrl, '/api/briefs/readiness', {
      analysis: { originalRequest: 'Incomplete analysis' },
    });
    const body = apiErrorResponseSchema.parse(await response.json());

    expect(response.status).toBe(400);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });
});
