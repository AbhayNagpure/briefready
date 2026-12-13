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
import { TO_BE_CONFIRMED } from '../../contracts/http/common.js';
import { StructuredCompletionError as GroqIntegrationError } from '../../integrations/structured-completion.js';
import { generateScopeNegotiation } from './scope-negotiation-generation.service.js';

const missingField = {
  status: 'missing' as const,
  value: TO_BE_CONFIRMED,
};

const analysisFixture = (): AnalyzeResponse => ({
  language: 'english',
  originalRequest:
    'Build a store and product catalogue for ₹50,000. Use the existing platform.',
  brief: {
    projectName: missingField,
    summary: { status: 'confirmed', value: 'Build an online store.' },
    objectives: missingField,
    targetAudience: missingField,
    scope: { status: 'confirmed', value: 'Build an online store.' },
    exclusions: missingField,
    functionality: {
      status: 'confirmed',
      value: 'Include a product catalogue.',
    },
    design: missingField,
    content: missingField,
    responsibilities: missingField,
    constraints: {
      status: 'confirmed',
      value: 'Use the existing platform.',
    },
    timeline: missingField,
    budget: { status: 'confirmed', value: 'Budget is ₹50,000.' },
    successCriteria: missingField,
  },
  requirements: [
    {
      id: 'requirement-store',
      category: 'scope',
      label: 'Store',
      status: 'confirmed',
      value: 'Build an online store.',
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
      id: 'requirement-catalogue',
      category: 'functionality',
      label: 'Product catalogue',
      status: 'confirmed',
      value: 'Include a product catalogue.',
      evidence: [
        {
          source: 'original_request',
          excerpt: 'product catalogue',
          startIndex: 18,
          endIndex: 35,
        },
      ],
    },
    {
      id: 'requirement-budget',
      category: 'budget',
      label: 'Budget',
      status: 'confirmed',
      value: 'Budget is ₹50,000.',
      evidence: [
        {
          source: 'original_request',
          excerpt: '₹50,000',
          startIndex: 40,
          endIndex: 47,
        },
      ],
    },
    {
      id: 'requirement-platform',
      category: 'technical',
      label: 'Platform',
      status: 'confirmed',
      value: 'Use the existing platform.',
      evidence: [
        {
          source: 'original_request',
          excerpt: 'Use the existing platform',
          startIndex: 49,
          endIndex: 74,
        },
      ],
    },
    {
      id: 'requirement-deadline',
      category: 'timeline',
      label: 'Deadline',
      status: 'missing',
      value: TO_BE_CONFIRMED,
    },
  ],
  deliverables: [
    {
      id: 'deliverable-store',
      name: 'Online store',
      description: 'Build an online store.',
      requirementIds: ['requirement-store'],
    },
    {
      id: 'deliverable-catalogue',
      name: 'Product catalogue',
      description: 'Include a product catalogue.',
      requirementIds: ['requirement-catalogue'],
    },
  ],
  clarificationQuestions: [
    {
      id: 'question-deadline',
      question: 'When do you need the project?',
      whyItMatters: 'The deadline affects planning.',
      suggestedAnswers: [],
      priority: 'high',
      requirementIds: ['requirement-deadline'],
    },
  ],
});

const validProviderResponse = () => ({
  potentialConflicts: [
    {
      drivers: ['scope', 'budget'],
      summary:
        'The confirmed scope and ₹50,000 budget may require a priority choice.',
      requirementIds: ['requirement-store', 'requirement-budget'],
    },
  ],
  proposals: [
    {
      id: 'proposal-core-first',
      title: 'Core store first',
      summary: 'Keep the store essential and defer the catalogue.',
      priorities: [
        { requirementId: 'requirement-store', priority: 'essential' },
        { requirementId: 'requirement-catalogue', priority: 'deferred' },
      ],
      tradeoffs: [
        {
          benefit: 'Keeps attention on the core store.',
          compromise: 'The catalogue remains outside the initial scope.',
        },
      ],
    },
  ],
});

beforeEach(() => {
  requestStructuredJsonCompletionMock.mockReset();
});

describe('generateScopeNegotiation', () => {
  it('uses one structured completion and returns a validated negotiation', async () => {
    const analysis = analysisFixture();
    const unchangedAnalysis = structuredClone(analysis);
    requestStructuredJsonCompletionMock.mockResolvedValue(
      validProviderResponse(),
    );

    const result = await generateScopeNegotiation({ analysis });

    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledOnce();
    expect(result).toMatchObject({
      analysisFingerprint: expect.stringMatching(/^[a-f0-9]{64}$/u),
      findings: expect.arrayContaining([
        expect.objectContaining({
          type: 'missing_information',
          field: 'deadline',
        }),
        expect.objectContaining({
          id: 'ai-conflict-1',
          type: 'potential_conflict',
          requirementIds: ['requirement-store', 'requirement-budget'],
        }),
      ]),
      proposals: validProviderResponse().proposals,
    });
    expect(analysis).toEqual(unchangedAnalysis);

    const request = requestStructuredJsonCompletionMock.mock.calls[0]?.[0];
    const context = JSON.parse(request.userMessages[0]) as Record<
      string,
      unknown
    >;
    expect(context).toMatchObject({
      prioritizableRequirements: [
        expect.objectContaining({ id: 'requirement-store' }),
        expect.objectContaining({ id: 'requirement-catalogue' }),
      ],
      constraintDecisions: expect.arrayContaining([
        expect.objectContaining({
          id: 'requirement-budget',
          value: 'Budget is ₹50,000.',
        }),
        expect.objectContaining({
          id: 'requirement-deadline',
          status: 'missing',
        }),
      ]),
    });
    expect(request.userMessages[0]).not.toContain('Build a store and');
    expect(request.responseSchema.name).toBe('briefready_scope_negotiation');
  });

  it.each([
    {
      name: 'an unknown priority reference',
      mutate: (response: ReturnType<typeof validProviderResponse>) => {
        response.proposals[0]!.priorities[0]!.requirementId =
          'requirement-unknown';
      },
    },
    {
      name: 'an incomplete priority assignment',
      mutate: (response: ReturnType<typeof validProviderResponse>) => {
        response.proposals[0]!.priorities.pop();
      },
    },
    {
      name: 'a conflict referencing an unresolved decision',
      mutate: (response: ReturnType<typeof validProviderResponse>) => {
        response.potentialConflicts[0]!.requirementIds = [
          'requirement-deadline',
        ];
      },
    },
    {
      name: 'an invented numeric constraint',
      mutate: (response: ReturnType<typeof validProviderResponse>) => {
        response.proposals[0]!.summary = 'Deliver everything for ₹99,999.';
      },
    },
  ])('rejects $name without changing state', async ({ mutate }) => {
    const analysis = analysisFixture();
    const unchangedAnalysis = structuredClone(analysis);
    const response = validProviderResponse();
    mutate(response);
    requestStructuredJsonCompletionMock.mockResolvedValue(response);

    await expect(generateScopeNegotiation({ analysis })).rejects.toMatchObject({
      code: 'MALFORMED_RESPONSE',
      message: 'The AI service returned an invalid scope negotiation response',
    });
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledOnce();
    expect(analysis).toEqual(unchangedAnalysis);
  });

  it('preserves provider failures and does not retry at the service layer', async () => {
    const providerError = new GroqIntegrationError(
      'RATE_LIMIT_ERROR',
      'Groq rate limit exceeded',
    );
    requestStructuredJsonCompletionMock.mockRejectedValue(providerError);

    await expect(
      generateScopeNegotiation({ analysis: analysisFixture() }),
    ).rejects.toBe(providerError);
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledOnce();
  });

  it('rejects an analysis with no negotiable work before inference', async () => {
    const analysis = analysisFixture();
    analysis.deliverables = [];

    await expect(generateScopeNegotiation({ analysis })).rejects.toMatchObject({
      code: 'INVALID_REQUEST',
    });
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });
});
