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
import {
  analyzeResponseSchema,
  type AnalyzeResponse,
} from './contracts/http/analyze.js';
import { TO_BE_CONFIRMED } from './contracts/http/common.js';
import { apiErrorResponseSchema } from './contracts/http/errors.js';
import {
  scopeApprovalResponseSchema,
  scopeNegotiationResponseSchema,
} from './contracts/http/scope-negotiation.js';
import { StructuredCompletionError as GroqIntegrationError } from './integrations/structured-completion.js';

const missingField = { status: 'missing' as const, value: TO_BE_CONFIRMED };
const originalRequest =
  'Build a store with a catalogue. A mobile app is excluded.';

const analysisFixture = (): AnalyzeResponse =>
  analyzeResponseSchema.parse({
    language: 'english',
    originalRequest,
    brief: {
      projectName: missingField,
      summary: { status: 'confirmed', value: 'Build an online store.' },
      objectives: missingField,
      targetAudience: missingField,
      scope: { status: 'confirmed', value: 'Build a store.' },
      exclusions: {
        status: 'confirmed',
        value: 'A mobile app is excluded.',
      },
      functionality: {
        status: 'confirmed',
        value: 'Include a catalogue.',
      },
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
        category: 'scope',
        label: 'Store',
        status: 'confirmed',
        value: 'Build a store.',
        evidence: [
          {
            source: 'original_request',
            excerpt: 'Build a store',
            startIndex: 0,
            endIndex: 13,
          },
        ],
      },
      {
        id: 'requirement-2',
        category: 'functionality',
        label: 'Catalogue',
        status: 'confirmed',
        value: 'Include a catalogue.',
        evidence: [
          {
            source: 'original_request',
            excerpt: 'catalogue',
            startIndex: 21,
            endIndex: 30,
          },
        ],
      },
    ],
    deliverables: [
      {
        id: 'deliverable-1',
        name: 'Store',
        description: 'Build a store.',
        requirementIds: ['requirement-1'],
      },
      {
        id: 'deliverable-2',
        name: 'Catalogue',
        description: 'Include a catalogue.',
        requirementIds: ['requirement-2'],
      },
    ],
    clarificationQuestions: [],
  });

const providerProposal = {
  potentialConflicts: [],
  proposals: [
    {
      id: 'proposal-1',
      title: 'Focused launch',
      summary: 'Build the core store first and defer the catalogue.',
      priorities: [
        { requirementId: 'requirement-1', priority: 'essential' },
        { requirementId: 'requirement-2', priority: 'deferred' },
      ],
      tradeoffs: [
        {
          benefit: 'Keeps the first scope focused.',
          compromise: 'The catalogue is deferred.',
        },
      ],
    },
  ],
} as const;

const postJson = (baseUrl: string, path: string, body: unknown) =>
  fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('scope negotiation API', () => {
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

  const negotiate = async (analysis: AnalyzeResponse) => {
    requestStructuredJsonCompletionMock.mockResolvedValue(providerProposal);
    const response = await postJson(baseUrl, '/api/briefs/negotiate', {
      analysis,
    });
    expect(response.status).toBe(200);
    return scopeNegotiationResponseSchema.parse(await response.json());
  };

  it('generates and applies an approved proposal while preserving canonical data', async () => {
    const analysis = analysisFixture();
    const negotiation = await negotiate(analysis);
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledTimes(1);

    const response = await postJson(baseUrl, '/api/briefs/negotiate/apply', {
      analysis,
      negotiation,
      action: { type: 'approve', proposalId: 'proposal-1' },
    });
    const result = scopeApprovalResponseSchema.parse(await response.json());

    expect(response.status).toBe(200);
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledTimes(1);
    expect(result.analysis.requirements).toEqual(analysis.requirements);
    expect(result.analysis.deliverables).toEqual(analysis.deliverables);
    expect(result.analysis.brief.exclusions).toEqual(analysis.brief.exclusions);
    expect(result.analysis.scopeOverlay?.priorities).toEqual(
      providerProposal.proposals[0].priorities,
    );
    expect(result.analysis.brief.scope.value).toContain('Essential:');
    expect(result.analysis.brief.scope.value).toContain('Deferred:');
  });

  it('rejects stale approval without another provider call', async () => {
    const analysis = analysisFixture();
    const negotiation = await negotiate(analysis);
    const changedAnalysis: AnalyzeResponse = {
      ...analysis,
      requirements: analysis.requirements.map((requirement) =>
        requirement.id === 'requirement-2' && requirement.status !== 'missing'
          ? { ...requirement, value: 'Include a searchable catalogue.' }
          : requirement,
      ),
    };
    requestStructuredJsonCompletionMock.mockClear();

    const response = await postJson(baseUrl, '/api/briefs/negotiate/apply', {
      analysis: changedAnalysis,
      negotiation,
      action: { type: 'approve', proposalId: 'proposal-1' },
    });
    const body = apiErrorResponseSchema.parse(await response.json());

    expect(response.status).toBe(409);
    expect(body.error.code).toBe('SCOPE_PROPOSAL_STALE');
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });

  it.each([
    [
      'unknown requirement',
      { requirementId: 'unknown', priority: 'essential' },
    ],
    [
      'invalid priority',
      { requirementId: 'requirement-1', priority: 'urgent' },
    ],
  ])(
    'rejects an %s assignment before applying it',
    async (_name, assignment) => {
      const analysis = analysisFixture();
      const negotiation = {
        analysisFingerprint: '0'.repeat(64),
        findings: [],
        proposals: [
          {
            ...providerProposal.proposals[0],
            priorities: [
              assignment,
              providerProposal.proposals[0].priorities[1],
            ],
          },
        ],
      };

      const response = await postJson(baseUrl, '/api/briefs/negotiate/apply', {
        analysis,
        negotiation,
        action: { type: 'approve', proposalId: 'proposal-1' },
      });
      const body = apiErrorResponseSchema.parse(await response.json());

      expect(response.status).toBe(400);
      expect(body.error.code).toBe('VALIDATION_ERROR');
      expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
    },
  );

  it('returns a sanitized provider failure', async () => {
    requestStructuredJsonCompletionMock.mockRejectedValue(
      new GroqIntegrationError(
        'PROVIDER_UNAVAILABLE',
        'Private provider diagnostic',
      ),
    );

    const response = await postJson(baseUrl, '/api/briefs/negotiate', {
      analysis: analysisFixture(),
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
  });

  it('recovers once on POST /api/briefs/negotiate after a semantic contract violation', async () => {
    const firstInvalid = {
      ...providerProposal,
      proposals: [
        {
          ...providerProposal.proposals[0],
          priorities: [
            ...providerProposal.proposals[0].priorities,
            { requirementId: 'requirement-unknown', priority: 'essential' },
          ],
        },
      ],
    };
    requestStructuredJsonCompletionMock
      .mockResolvedValueOnce(firstInvalid)
      .mockResolvedValueOnce(providerProposal);

    const response = await postJson(baseUrl, '/api/briefs/negotiate', {
      analysis: analysisFixture(),
    });
    const body = scopeNegotiationResponseSchema.parse(await response.json());

    expect(response.status).toBe(200);
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledTimes(2);
    expect(body.proposals).toEqual(providerProposal.proposals);
  });

  it('rejects unsupported numeric claims with HTTP 502 even after recovery attempt', async () => {
    const invalidNumeric = {
      ...providerProposal,
      proposals: [
        {
          ...providerProposal.proposals[0],
          summary: 'Deliver for ₹75,000 in 2 weeks.',
        },
      ],
    };
    requestStructuredJsonCompletionMock.mockResolvedValue(invalidNumeric);

    const response = await postJson(baseUrl, '/api/briefs/negotiate', {
      analysis: analysisFixture(),
    });
    const body = apiErrorResponseSchema.parse(await response.json());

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
