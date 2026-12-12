import { describe, expect, it } from 'vitest';

import type { ReadinessAssessment } from '../../lib/briefs-api';
import {
  displayedReadinessStatus,
  partitionReadinessDecisions,
  reconcileAcceptanceCriteria,
} from './readiness-state';

const assessment = (
  overrides: Partial<ReadinessAssessment> = {},
): ReadinessAssessment => ({
  analysisFingerprint: '0'.repeat(64),
  status: 'needs_acceptance_review',
  unresolvedDecisions: [],
  acceptanceCriteria: [],
  acceptanceCriteriaApproved: false,
  ...overrides,
});

describe('readiness draft state', () => {
  it('preserves edited criteria across tab and assessment refreshes', () => {
    const current = [
      {
        id: 'acceptance-1-1',
        deliverableId: 'deliverable-1',
        statement: 'Keep this manual edit.',
      },
    ];
    const incoming = [
      {
        ...current[0]!,
        statement: 'New generated wording.',
      },
      {
        id: 'acceptance-1-2',
        deliverableId: 'deliverable-1',
        statement: 'New criterion.',
      },
    ];

    expect(
      reconcileAcceptanceCriteria(
        current,
        incoming,
        new Set(['acceptance-1-1']),
      ),
    ).toEqual([current[0], incoming[1]]);
  });

  it('does not move an edit to a different deliverable with a reused ID', () => {
    const current = [
      {
        id: 'acceptance-1-1',
        deliverableId: 'deliverable-old',
        statement: 'Old manual edit.',
      },
    ];
    const incoming = [
      {
        id: 'acceptance-1-1',
        deliverableId: 'deliverable-new',
        statement: 'New valid criterion.',
      },
    ];

    expect(
      reconcileAcceptanceCriteria(
        current,
        incoming,
        new Set(['acceptance-1-1']),
      ),
    ).toEqual(incoming);
  });

  it('separates blockers and never displays a blocked project as ready', () => {
    const result = assessment({
      status: 'ready_to_start',
      acceptanceCriteriaApproved: true,
      unresolvedDecisions: [
        { requirementId: 'requirement-1', classification: 'blocking' },
        { requirementId: 'requirement-2', classification: 'non_blocking' },
      ],
    });

    expect(partitionReadinessDecisions(result)).toEqual({
      blocking: [result.unresolvedDecisions[0]],
      nonBlocking: [result.unresolvedDecisions[1]],
    });
    expect(displayedReadinessStatus(result, false)).toBe('blocked');
  });

  it('requires renewed approval after criteria are edited', () => {
    const approved = assessment({
      status: 'ready_to_start',
      acceptanceCriteriaApproved: true,
    });

    expect(displayedReadinessStatus(approved, true)).toBe(
      'needs_acceptance_review',
    );
  });
});
