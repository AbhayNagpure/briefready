import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestStructuredJsonCompletionMock = vi.hoisted(() => vi.fn());
const recordReadinessDiagnosticMock = vi.hoisted(() => vi.fn());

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

vi.mock('./readiness.diagnostics.js', () => ({
  recordReadinessDiagnostic: recordReadinessDiagnosticMock,
}));

import type { AnalyzeResponse } from '../../contracts/http/analyze.js';
import { TO_BE_CONFIRMED } from '../../contracts/http/common.js';
import { StructuredCompletionError as GroqIntegrationError } from '../../integrations/structured-completion.js';
import {
  generateReadinessAssessment,
  readinessGenerationJsonSchema,
} from './readiness-generation.service.js';

const missingField = {
  status: 'missing' as const,
  value: TO_BE_CONFIRMED,
};

const analysisFixture = (): AnalyzeResponse => ({
  language: 'english',
  originalRequest: 'Build a portfolio website with a photo gallery.',
  brief: {
    projectName: missingField,
    summary: {
      status: 'confirmed',
      value: 'Build a portfolio website with a photo gallery.',
    },
    objectives: missingField,
    targetAudience: missingField,
    scope: {
      status: 'confirmed',
      value: 'Build a portfolio website with a photo gallery.',
    },
    exclusions: missingField,
    functionality: {
      status: 'confirmed',
      value: 'Include a photo gallery.',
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
      id: 'requirement-gallery',
      category: 'functionality',
      label: 'Photo gallery',
      status: 'confirmed',
      value: 'Include a photo gallery.',
      evidence: [
        {
          source: 'original_request',
          excerpt: 'photo gallery',
          startIndex: 33,
          endIndex: 46,
        },
      ],
    },
  ],
  deliverables: [
    {
      id: 'deliverable-website',
      name: 'Portfolio website',
      description: 'Build a portfolio website.',
      requirementIds: ['requirement-website'],
    },
    {
      id: 'deliverable-gallery',
      name: 'Photo gallery',
      description: 'Include a photo gallery.',
      requirementIds: ['requirement-gallery'],
    },
  ],
  clarificationQuestions: [],
  scopeOverlay: {
    proposalId: 'proposal-1',
    proposalTitle: 'Website first',
    analysisFingerprint: '0'.repeat(64),
    priorities: [
      { requirementId: 'requirement-website', priority: 'essential' },
      { requirementId: 'requirement-gallery', priority: 'deferred' },
    ],
  },
});

const criterion = (
  statement: string,
  requirementIds: string[] = ['requirement-website'],
) => ({ statement, requirementIds });

const validProviderResponse = () => ({
  deliverables: [
    {
      deliverableId: 'deliverable-website',
      criteria: [criterion('The portfolio website opens successfully.')],
    },
  ],
});

beforeEach(() => {
  requestStructuredJsonCompletionMock.mockReset();
  recordReadinessDiagnosticMock.mockReset();
});

describe('generateReadinessAssessment', () => {
  it('uses one structured completion and excludes deferred work', async () => {
    const analysis = analysisFixture();
    const unchangedAnalysis = structuredClone(analysis);
    requestStructuredJsonCompletionMock.mockResolvedValue(
      validProviderResponse(),
    );

    const result = await generateReadinessAssessment({ analysis });

    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledOnce();
    expect(result).toMatchObject({
      status: 'needs_acceptance_review',
      acceptanceCriteriaApproved: false,
      acceptanceCriteria: [
        {
          id: 'acceptance-1-1',
          deliverableId: 'deliverable-website',
          statement: 'The portfolio website opens successfully.',
        },
      ],
    });
    expect(analysis).toEqual(unchangedAnalysis);

    const request = requestStructuredJsonCompletionMock.mock.calls[0]?.[0];
    const context = JSON.parse(request.userMessages[0]) as {
      deliverables: {
        id: string;
        confirmedRequirements: { id: string; value: string }[];
      }[];
    };
    expect(context.deliverables).toEqual([
      expect.objectContaining({
        id: 'deliverable-website',
        confirmedRequirements: [
          {
            id: 'requirement-website',
            value: 'Build a portfolio website.',
          },
        ],
      }),
    ]);
    expect(request.userMessages[0]).not.toContain('deliverable-gallery');
    expect(request.responseSchema.name).toBe('briefready_project_readiness');
    expect(recordReadinessDiagnosticMock).toHaveBeenCalledWith(
      'readiness_assessment_validation',
      'passed',
      expect.objectContaining({ acceptanceCriterionCount: 1 }),
    );
  });

  it('accepts a legitimate paraphrase through confirmed requirement references', async () => {
    requestStructuredJsonCompletionMock.mockResolvedValue({
      deliverables: [
        {
          deliverableId: 'deliverable-website',
          criteria: [
            criterion('The finished site is available for a person to review.'),
          ],
        },
      ],
    });

    const result = await generateReadinessAssessment({
      analysis: analysisFixture(),
    });

    expect(result.acceptanceCriteria).toEqual([
      expect.objectContaining({
        statement: 'The finished site is available for a person to review.',
      }),
    ]);
    expect(result.acceptanceCriteriaApproved).toBe(false);
  });

  it('accepts natural Hinglish criteria without lexical matching', async () => {
    const analysis = analysisFixture();
    analysis.language = 'hinglish';
    requestStructuredJsonCompletionMock.mockResolvedValue({
      deliverables: [
        {
          deliverableId: 'deliverable-website',
          criteria: [
            criterion('Final site review ke liye browser mein khulti hai.'),
          ],
        },
      ],
    });

    const result = await generateReadinessAssessment({ analysis });

    expect(result.acceptanceCriteria[0]?.statement).toBe(
      'Final site review ke liye browser mein khulti hai.',
    );
  });

  it('rejects an unknown deliverable reference', async () => {
    const analysis = analysisFixture();
    const unchangedAnalysis = structuredClone(analysis);
    requestStructuredJsonCompletionMock.mockResolvedValue({
      deliverables: [
        {
          deliverableId: 'deliverable-unknown',
          criteria: [criterion('The portfolio website opens successfully.')],
        },
      ],
    });

    await expect(
      generateReadinessAssessment({ analysis }),
    ).rejects.toMatchObject({ code: 'MALFORMED_RESPONSE' });
    expect(recordReadinessDiagnosticMock).toHaveBeenCalledWith(
      'deliverable_coverage_validation',
      'failed',
      expect.objectContaining({ reason: 'deliverable_coverage_mismatch' }),
    );
    expect(analysis).toEqual(unchangedAnalysis);
  });

  it('identifies response schema failures without logging response content', async () => {
    requestStructuredJsonCompletionMock.mockResolvedValue({
      deliverables: [
        {
          deliverableId: 'deliverable-website',
          criteria: [],
        },
      ],
    });

    await expect(
      generateReadinessAssessment({ analysis: analysisFixture() }),
    ).rejects.toMatchObject({ code: 'MALFORMED_RESPONSE' });
    expect(recordReadinessDiagnosticMock).toHaveBeenCalledWith(
      'response_schema_validation',
      'failed',
      expect.objectContaining({
        reason: 'response_schema_invalid',
        issuePaths: expect.any(Array),
      }),
    );
    expect(
      JSON.stringify(recordReadinessDiagnosticMock.mock.calls),
    ).not.toContain('deliverable-website');
  });

  it('retains valid criteria while filtering unsupported functionality', async () => {
    const analysis = analysisFixture();
    analysis.requirements.push({
      id: 'requirement-login',
      category: 'functionality',
      label: 'Customer login',
      status: 'missing',
      value: TO_BE_CONFIRMED,
    });
    requestStructuredJsonCompletionMock.mockResolvedValue({
      deliverables: [
        {
          deliverableId: 'deliverable-website',
          criteria: [
            criterion('The portfolio website opens successfully.'),
            criterion('Customers can use customer login to sign in.'),
          ],
        },
      ],
    });

    const result = await generateReadinessAssessment({ analysis });

    expect(result.acceptanceCriteria).toEqual([
      expect.objectContaining({
        statement: 'The portfolio website opens successfully.',
      }),
    ]);
    expect(recordReadinessDiagnosticMock).toHaveBeenCalledWith(
      'requirement_reference_validation',
      'passed',
      expect.objectContaining({
        retainedCriterionCount: 1,
        unsupportedDecisionOverlapCount: 1,
      }),
    );
  });

  it('uses a manual-review draft when all criteria are unsupported', async () => {
    const analysis = analysisFixture();
    analysis.requirements.push({
      id: 'requirement-login',
      category: 'functionality',
      label: 'Customer login',
      status: 'missing',
      value: TO_BE_CONFIRMED,
    });
    requestStructuredJsonCompletionMock.mockResolvedValue({
      deliverables: [
        {
          deliverableId: 'deliverable-website',
          criteria: [criterion('Customers can use customer login to sign in.')],
        },
      ],
    });

    const result = await generateReadinessAssessment({ analysis });

    expect(result.acceptanceCriteria).toEqual([
      expect.objectContaining({
        deliverableId: 'deliverable-website',
        statement:
          'Manual review required — confirmed requirement: Build a portfolio website.',
      }),
    ]);
    expect(result.acceptanceCriteriaApproved).toBe(false);
    expect(result.status).toBe('blocked');
  });

  it('filters invented numerical thresholds and keeps deliverable coverage', async () => {
    requestStructuredJsonCompletionMock.mockResolvedValue({
      deliverables: [
        {
          deliverableId: 'deliverable-website',
          criteria: [
            criterion('The portfolio website loads in under 2 seconds.'),
          ],
        },
      ],
    });

    const result = await generateReadinessAssessment({
      analysis: analysisFixture(),
    });

    expect(result.acceptanceCriteria[0]?.statement).toMatch(
      /^Manual review required/u,
    );
    expect(recordReadinessDiagnosticMock).toHaveBeenCalledWith(
      'numeric_claim_validation',
      'passed',
      { unsupportedNumericCriterionCount: 1 },
    );
  });

  it('filters invalid requirement references and keeps deliverable coverage', async () => {
    requestStructuredJsonCompletionMock.mockResolvedValue({
      deliverables: [
        {
          deliverableId: 'deliverable-website',
          criteria: [
            criterion('The portfolio website opens successfully.', [
              'requirement-unknown',
            ]),
          ],
        },
      ],
    });

    const result = await generateReadinessAssessment({
      analysis: analysisFixture(),
    });

    expect(result.acceptanceCriteria[0]?.statement).toMatch(
      /^Manual review required/u,
    );
    expect(recordReadinessDiagnosticMock).toHaveBeenCalledWith(
      'requirement_reference_validation',
      'passed',
      expect.objectContaining({ invalidRequirementReferenceCount: 1 }),
    );
  });

  it('covers every in-scope deliverable after filtering invalid criteria', async () => {
    const analysis = analysisFixture();
    analysis.scopeOverlay!.priorities[1] = {
      requirementId: 'requirement-gallery',
      priority: 'essential',
    };
    requestStructuredJsonCompletionMock.mockResolvedValue({
      deliverables: [
        {
          deliverableId: 'deliverable-website',
          criteria: [criterion('The portfolio website opens successfully.')],
        },
        {
          deliverableId: 'deliverable-gallery',
          criteria: [
            criterion('The gallery displays 100 photographs.', [
              'requirement-gallery',
            ]),
          ],
        },
      ],
    });

    const result = await generateReadinessAssessment({ analysis });

    expect(
      result.acceptanceCriteria.map(({ deliverableId }) => deliverableId),
    ).toEqual(['deliverable-website', 'deliverable-gallery']);
    expect(result.acceptanceCriteria[1]?.statement).toBe(
      'Manual review required — confirmed requirement: Include a photo gallery.',
    );
  });

  it('distinguishes structured response parsing failures', async () => {
    const parsingError = new GroqIntegrationError(
      'MALFORMED_RESPONSE',
      'Private raw provider response',
    );
    requestStructuredJsonCompletionMock.mockRejectedValue(parsingError);

    await expect(
      generateReadinessAssessment({ analysis: analysisFixture() }),
    ).rejects.toBe(parsingError);
    expect(recordReadinessDiagnosticMock).toHaveBeenCalledWith(
      'structured_response_parsing',
      'failed',
      { reason: 'MALFORMED_RESPONSE' },
    );
    expect(
      JSON.stringify(recordReadinessDiagnosticMock.mock.calls),
    ).not.toContain('Private raw provider response');
  });

  it('preserves provider failures without service-level retries', async () => {
    const providerError = new GroqIntegrationError(
      'PROVIDER_UNAVAILABLE',
      'Private provider diagnostic',
    );
    requestStructuredJsonCompletionMock.mockRejectedValue(providerError);

    await expect(
      generateReadinessAssessment({ analysis: analysisFixture() }),
    ).rejects.toBe(providerError);
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledOnce();
    expect(recordReadinessDiagnosticMock).toHaveBeenCalledWith(
      'provider_completion',
      'failed',
      { reason: 'PROVIDER_UNAVAILABLE' },
    );
    expect(
      JSON.stringify(recordReadinessDiagnosticMock.mock.calls),
    ).not.toContain('Private provider diagnostic');
  });

  it('emits a strict structured-output JSON schema', () => {
    expect(readinessGenerationJsonSchema).toMatchObject({
      type: 'object',
      additionalProperties: false,
      required: ['deliverables'],
    });
  });
});
