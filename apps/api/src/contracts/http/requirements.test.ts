import { describe, expect, it } from 'vitest';

import { requirementSchema } from './requirements.js';

const originalRequestEvidence = {
  source: 'original_request',
  excerpt: 'The site must support online bookings.',
  startIndex: 0,
  endIndex: 39,
} as const;

const requirementBase = {
  id: 'requirement-1',
  category: 'functionality',
  label: 'Online booking',
} as const;

describe('requirementSchema', () => {
  it('accepts confirmed, unclear, and missing requirements', () => {
    const requirements = [
      {
        ...requirementBase,
        status: 'confirmed',
        value: 'Customers can book appointments online.',
        evidence: [originalRequestEvidence],
      },
      {
        ...requirementBase,
        id: 'requirement-2',
        status: 'unclear',
        value: 'Bookings may require manager approval.',
        evidence: [
          {
            source: 'client_answer',
            clientAnswerId: 'answer-1',
            excerpt: 'I think a manager should approve each booking.',
          },
        ],
      },
      {
        ...requirementBase,
        id: 'requirement-3',
        status: 'missing',
        value: 'To be confirmed',
      },
    ];

    for (const requirement of requirements) {
      expect(requirementSchema.safeParse(requirement).success).toBe(true);
    }
  });

  it('rejects unsupported statuses', () => {
    const result = requirementSchema.safeParse({
      ...requirementBase,
      status: 'pending',
      value: 'Awaiting review',
      evidence: [originalRequestEvidence],
    });

    expect(result.success).toBe(false);
  });

  it.each(['confirmed', 'unclear'] as const)(
    'requires evidence for %s requirements',
    (status) => {
      const result = requirementSchema.safeParse({
        ...requirementBase,
        status,
        value: 'Customers can book appointments online.',
        evidence: [],
      });

      expect(result.success).toBe(false);
    },
  );

  it('rejects evidence on missing requirements', () => {
    const result = requirementSchema.safeParse({
      ...requirementBase,
      status: 'missing',
      value: 'To be confirmed',
      evidence: [originalRequestEvidence],
    });

    expect(result.success).toBe(false);
  });
});
