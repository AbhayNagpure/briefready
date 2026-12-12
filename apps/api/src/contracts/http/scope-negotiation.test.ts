import { describe, expect, it } from 'vitest';

import type { AnalyzeResponse } from './analyze.js';
import { TO_BE_CONFIRMED } from './common.js';
import {
  scopeApprovalRequestSchema,
  scopeNegotiationSchema,
} from './scope-negotiation.js';

const missingField = {
  status: 'missing' as const,
  value: TO_BE_CONFIRMED,
};

const analysisFixture = (): AnalyzeResponse => ({
  language: 'english',
  originalRequest: 'Build a website with a product catalogue.',
  brief: {
    projectName: missingField,
    summary: {
      status: 'confirmed',
      value: 'Build a website with a product catalogue.',
    },
    objectives: missingField,
    targetAudience: missingField,
    scope: { status: 'confirmed', value: 'Build a website.' },
    exclusions: missingField,
    functionality: {
      status: 'confirmed',
      value: 'Include a product catalogue.',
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
      label: 'Website',
      status: 'confirmed',
      value: 'Build a website.',
      evidence: [
        {
          source: 'original_request',
          excerpt: 'Build a website',
          startIndex: 0,
          endIndex: 15,
        },
      ],
    },
    {
      id: 'requirement-2',
      category: 'functionality',
      label: 'Product catalogue',
      status: 'confirmed',
      value: 'Include a product catalogue.',
      evidence: [
        {
          source: 'original_request',
          excerpt: 'product catalogue',
          startIndex: 21,
          endIndex: 38,
        },
      ],
    },
  ],
  deliverables: [
    {
      id: 'deliverable-1',
      name: 'Website',
      description: 'Build a website.',
      requirementIds: ['requirement-1'],
    },
    {
      id: 'deliverable-2',
      name: 'Product catalogue',
      description: 'Include a product catalogue.',
      requirementIds: ['requirement-2'],
    },
  ],
  clarificationQuestions: [],
});

const proposalFixture = () => ({
  id: 'proposal-1',
  title: 'Recommended scope',
  summary: 'Keep the website essential and defer the catalogue.',
  priorities: [
    { requirementId: 'requirement-1', priority: 'essential' as const },
    { requirementId: 'requirement-2', priority: 'deferred' as const },
  ],
  tradeoffs: [
    {
      benefit: 'Keeps the initial scope smaller.',
      compromise: 'The catalogue is not included in the initial scope.',
    },
  ],
});

const negotiationFixture = () => ({
  analysisFingerprint: 'a'.repeat(64),
  findings: [],
  proposals: [proposalFixture()],
});

describe('scope negotiation contracts', () => {
  it('accepts complete priorities for deliverable-backed requirements', () => {
    const result = scopeApprovalRequestSchema.safeParse({
      analysis: analysisFixture(),
      negotiation: negotiationFixture(),
      action: { type: 'approve', proposalId: 'proposal-1' },
    });

    expect(result.success).toBe(true);
  });

  it('rejects incomplete, unknown, and duplicate priority assignments', () => {
    const cases = [
      proposalFixture().priorities.slice(0, 1),
      [
        ...proposalFixture().priorities,
        { requirementId: 'requirement-unknown', priority: 'optional' },
      ],
      [
        ...proposalFixture().priorities,
        { requirementId: 'requirement-1', priority: 'optional' },
      ],
    ];

    for (const priorities of cases) {
      expect(
        scopeApprovalRequestSchema.safeParse({
          analysis: analysisFixture(),
          negotiation: {
            ...negotiationFixture(),
            proposals: [{ ...proposalFixture(), priorities }],
          },
          action: { type: 'approve', proposalId: 'proposal-1' },
        }).success,
      ).toBe(false);
    }
  });

  it('rejects duplicate finding and proposal IDs', () => {
    const negotiation = negotiationFixture();

    expect(
      scopeNegotiationSchema.safeParse({
        ...negotiation,
        findings: [
          {
            id: 'finding-1',
            type: 'missing_information',
            field: 'budget',
            status: 'missing',
          },
          {
            id: 'finding-1',
            type: 'missing_information',
            field: 'deadline',
            status: 'missing',
          },
        ],
      }).success,
    ).toBe(false);
    expect(
      scopeNegotiationSchema.safeParse({
        ...negotiation,
        proposals: [proposalFixture(), proposalFixture()],
      }).success,
    ).toBe(false);
  });

  it('rejects findings that reference unknown requirements', () => {
    expect(
      scopeApprovalRequestSchema.safeParse({
        analysis: analysisFixture(),
        negotiation: {
          ...negotiationFixture(),
          findings: [
            {
              id: 'conflict-1',
              type: 'potential_conflict',
              drivers: ['scope', 'budget'],
              summary: 'Two budget constraints conflict.',
              requirementIds: ['requirement-unknown'],
            },
          ],
        },
        action: { type: 'approve', proposalId: 'proposal-1' },
      }).success,
    ).toBe(false);
  });
});
