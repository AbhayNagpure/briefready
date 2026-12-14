import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestStructuredJsonCompletionMock = vi.hoisted(() => vi.fn());
const recordScopeNegotiationDiagnosticMock = vi.hoisted(() => vi.fn());

vi.mock('./scope-negotiation.diagnostics.js', () => ({
  recordScopeNegotiationDiagnostic: recordScopeNegotiationDiagnosticMock,
}));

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

const analysisWithNonNegotiableDeliverables = (): AnalyzeResponse => {
  const analysis = analysisFixture();
  analysis.brief.exclusions = {
    status: 'confirmed',
    value: 'A mobile app is excluded.',
  };
  analysis.requirements.push(
    {
      id: 'requirement-responsibility',
      category: 'responsibilities',
      label: 'Client content',
      status: 'confirmed',
      value: 'The client supplies approved product content.',
      evidence: [
        {
          source: 'original_request',
          excerpt: 'client supplies approved product content',
          startIndex: 0,
          endIndex: 40,
        },
      ],
    },
    {
      id: 'requirement-constraint',
      category: 'constraints',
      label: 'Platform constraint',
      status: 'confirmed',
      value: 'Use the existing platform.',
      evidence: [
        {
          source: 'original_request',
          excerpt: 'Use the existing platform',
          startIndex: 0,
          endIndex: 25,
        },
      ],
    },
    {
      id: 'requirement-exclusion',
      category: 'functionality',
      label: 'Mobile app exclusion',
      status: 'confirmed',
      value: 'A mobile app is excluded.',
      evidence: [
        {
          source: 'original_request',
          excerpt: 'mobile app is excluded',
          startIndex: 0,
          endIndex: 23,
        },
      ],
    },
  );
  analysis.deliverables.push(
    {
      id: 'deliverable-responsibility',
      name: 'Client content',
      description: 'The client supplies approved product content.',
      requirementIds: ['requirement-responsibility'],
    },
    {
      id: 'deliverable-constraint',
      name: 'Existing platform',
      description: 'Use the existing platform.',
      requirementIds: ['requirement-constraint'],
    },
    {
      id: 'deliverable-exclusion',
      name: 'Mobile app',
      description: 'A mobile app is excluded.',
      requirementIds: ['requirement-exclusion'],
    },
  );
  return analysis;
};

beforeEach(() => {
  requestStructuredJsonCompletionMock.mockReset();
  recordScopeNegotiationDiagnosticMock.mockReset();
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
    expect(request.systemInstructions).toContain(
      'requirement-store, requirement-catalogue',
    );
    expect(request.systemInstructions).toContain(
      'do NOT introduce any extra, invented, or non-prioritizable IDs',
    );
    expect(request.responseSchema.name).toBe('briefready_scope_negotiation');
  });

  it('keeps constraints, responsibilities and exclusions out of scope priorities', async () => {
    const analysis = analysisWithNonNegotiableDeliverables();
    requestStructuredJsonCompletionMock.mockResolvedValue(
      validProviderResponse(),
    );

    const result = await generateScopeNegotiation({ analysis });
    const request = requestStructuredJsonCompletionMock.mock.calls[0]?.[0];
    const context = JSON.parse(request.userMessages[0]) as {
      prioritizableRequirements: Array<{ id: string }>;
      supportingConfirmedRequirements: Array<{ id: string }>;
      constraintDecisions: Array<{ id: string }>;
    };

    expect(
      result.proposals[0]?.priorities.map(({ requirementId }) => requirementId),
    ).toEqual(['requirement-store', 'requirement-catalogue']);
    expect(context.prioritizableRequirements.map(({ id }) => id)).toEqual([
      'requirement-store',
      'requirement-catalogue',
    ]);
    expect(context.constraintDecisions.map(({ id }) => id)).toContain(
      'requirement-constraint',
    );
    expect(
      context.supportingConfirmedRequirements.map(({ id }) => id),
    ).toContain('requirement-responsibility');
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
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledTimes(2);
    expect(analysis).toEqual(unchangedAnalysis);
  });

  it('recovers with one bounded retry and sanitized feedback after a recoverable semantic contract violation', async () => {
    const analysis = analysisFixture();
    const firstInvalid = validProviderResponse();
    firstInvalid.proposals[0]!.priorities.push({
      requirementId: 'requirement-budget',
      priority: 'essential',
    });
    const secondValid = validProviderResponse();
    requestStructuredJsonCompletionMock
      .mockResolvedValueOnce(firstInvalid)
      .mockResolvedValueOnce(secondValid);

    const result = await generateScopeNegotiation({ analysis });

    expect(result.proposals).toEqual(secondValid.proposals);
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledTimes(2);
    const secondCallUserMessages =
      requestStructuredJsonCompletionMock.mock.calls[1]?.[0].userMessages;
    expect(secondCallUserMessages).toHaveLength(2);
    expect(secondCallUserMessages?.[1]).toContain('priority assignment');
    expect(secondCallUserMessages?.[1]).toContain(
      'Allowed prioritizable requirement IDs are ONLY: requirement-store, requirement-catalogue',
    );
    expect(secondCallUserMessages?.[1]).toContain(
      'must NOT include any extra, invented, or non-prioritizable IDs',
    );
    expect(secondCallUserMessages?.[1]).not.toContain('₹50,000');
    expect(recordScopeNegotiationDiagnosticMock).toHaveBeenCalledWith(
      'scope_negotiation_validation',
      'failed',
      expect.objectContaining({
        attempt: 1,
        retrying: true,
        reason: 'scope_negotiation_contract_invalid',
      }),
    );
    expect(recordScopeNegotiationDiagnosticMock).toHaveBeenCalledWith(
      'scope_negotiation_validation',
      'passed',
      expect.objectContaining({
        attempt: 2,
        recovered: true,
      }),
    );
  });

  it('recovers once after an invented numeric claim or unconfirmed conflict reference while still validating the second response', async () => {
    const analysis = analysisFixture();
    const invalidNumeric = validProviderResponse();
    invalidNumeric.proposals[0]!.summary = 'Launch in 2 weeks for ₹50,000.';
    const stillInvalidConflict = validProviderResponse();
    stillInvalidConflict.potentialConflicts[0]!.requirementIds = [
      'requirement-deadline',
    ];
    requestStructuredJsonCompletionMock
      .mockResolvedValueOnce(invalidNumeric)
      .mockResolvedValueOnce(stillInvalidConflict);

    await expect(generateScopeNegotiation({ analysis })).rejects.toMatchObject({
      code: 'MALFORMED_RESPONSE',
    });
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledTimes(2);
    expect(recordScopeNegotiationDiagnosticMock).toHaveBeenCalledWith(
      'conflict_reference_validation',
      'failed',
      expect.objectContaining({
        attempt: 2,
        retrying: false,
      }),
    );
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

  it('accepts equivalent currency formats and harmless structural numbering without failing validation', async () => {
    const analysis = analysisFixture();
    analysis.brief.timeline = {
      status: 'confirmed',
      value: 'Deliver in six weeks.',
    };
    const response = validProviderResponse();
    response.proposals[0]!.title = 'Option 1: Phase 1 store launch';
    response.proposals[0]!.summary =
      '1. Prioritize the store within INR 50,000 over a 6-week schedule.';
    requestStructuredJsonCompletionMock.mockResolvedValue(response);

    const result = await generateScopeNegotiation({ analysis });

    expect(result.proposals[0]?.title).toBe('Option 1: Phase 1 store launch');
  });

  it('rejects different currencies or units in scope proposals without exposing raw content in diagnostics', async () => {
    const analysis = analysisFixture();
    analysis.brief.timeline = {
      status: 'confirmed',
      value: 'Deliver in 6 weeks.',
    };
    const response = validProviderResponse();
    response.proposals[0]!.summary = 'Build the store for $50,000 in 6 days.';
    requestStructuredJsonCompletionMock.mockResolvedValue(response);

    await expect(generateScopeNegotiation({ analysis })).rejects.toMatchObject({
      code: 'MALFORMED_RESPONSE',
    });
    expect(recordScopeNegotiationDiagnosticMock).toHaveBeenCalledWith(
      'numeric_claim_validation',
      'failed',
      expect.objectContaining({
        reason: 'unsupported_numeric_claim',
        unsupportedClaimCount: 2,
      }),
    );
    expect(
      JSON.stringify(recordScopeNegotiationDiagnosticMock.mock.calls),
    ).not.toContain('$50,000');
  });

  it('rejects an analysis with no negotiable work before inference', async () => {
    const analysis = analysisFixture();
    analysis.deliverables = [];

    await expect(generateScopeNegotiation({ analysis })).rejects.toMatchObject({
      code: 'INVALID_REQUEST',
    });
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });

  it('instructs conditional feasibility and recovers after unconditional deadline certainty or unsupported budget pressure', async () => {
    const analysis = analysisFixture();
    analysis.brief.budget = missingField;
    analysis.requirements = analysis.requirements.filter(
      ({ id }) => id !== 'requirement-budget',
    );
    analysis.brief.timeline = {
      status: 'confirmed',
      value: 'Deliver in 4 weeks.',
    };

    const unsupportedResponse = validProviderResponse();
    unsupportedResponse.potentialConflicts = [];
    unsupportedResponse.proposals[0]!.summary =
      'Reduces budget pressure and meets the 4-week deadline.';
    const conditionalResponse = validProviderResponse();
    conditionalResponse.potentialConflicts = [];
    conditionalResponse.proposals[0]!.summary =
      'Prioritizes the core store first so targeting the 4-week goal depends on effort sizing and confirming the unconfirmed budget.';
    conditionalResponse.proposals[0]!.tradeoffs[0] = {
      benefit:
        'May help hit the 4-week target if effort stays small and content arrives early.',
      compromise:
        'Total cost remains unconfirmed until budget assumptions and catalogue scope are settled.',
    };

    requestStructuredJsonCompletionMock
      .mockResolvedValueOnce(unsupportedResponse)
      .mockResolvedValueOnce(conditionalResponse);

    const result = await generateScopeNegotiation({ analysis });

    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledTimes(2);
    expect(
      requestStructuredJsonCompletionMock.mock.calls[0]?.[0].systemInstructions,
    ).toContain('Distinguish confirmed facts, assumptions/dependencies');
    expect(
      requestStructuredJsonCompletionMock.mock.calls[1]?.[0].userMessages[1],
    ).toContain('unconditional_budget_or_deadline_certainty');
    expect(
      requestStructuredJsonCompletionMock.mock.calls[1]?.[0].userMessages[1],
    ).toContain('unsupported_budget_pressure');
    expect(recordScopeNegotiationDiagnosticMock).toHaveBeenCalledWith(
      'numeric_claim_validation',
      'failed',
      expect.objectContaining({
        reason: 'unsupported_feasibility_claim',
        attempt: 1,
        retrying: true,
      }),
    );
    expect(result.proposals[0]?.summary).toContain('depends on effort sizing');
  });

  it('rejects repeated unsupported deadline guarantees after two attempts without fabricating success', async () => {
    const analysis = analysisFixture();
    analysis.brief.timeline = {
      status: 'confirmed',
      value: 'Deliver in 4 weeks.',
    };
    const guaranteedResponse = validProviderResponse();
    guaranteedResponse.proposals[0]!.tradeoffs[0]!.benefit =
      'Guarantees on-time launch within the ₹50,000 budget.';
    requestStructuredJsonCompletionMock.mockResolvedValue(guaranteedResponse);

    await expect(generateScopeNegotiation({ analysis })).rejects.toMatchObject({
      code: 'MALFORMED_RESPONSE',
    });
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledTimes(2);
  });
});
