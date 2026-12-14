import { describe, expect, it } from 'vitest';

import type { ReadinessAssessment } from '../../lib/briefs-api';
import {
  applyGeneratedReadinessAssessment,
  blockingClarificationQuestions,
  displayedReadinessStatus,
  partitionReadinessDecisions,
  reconcileAcceptanceCriteria,
  reconcileReadinessAfterAnalysisUpdateState,
  retainApplicableEditedCriterionIds,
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

  it('clears readiness criteria and edited IDs when upstream invalidates readiness', () => {
    const currentAssessment = assessment({
      analysisFingerprint: 'a'.repeat(64),
    });
    const currentCriteria = [
      {
        id: 'acceptance-1-1',
        deliverableId: 'deliverable-1',
        statement: 'Obsolete manual edit.',
      },
    ];

    expect(
      reconcileReadinessAfterAnalysisUpdateState({
        readinessOverlay: undefined,
        currentAssessment,
        currentCriteria,
        editedIds: new Set(['acceptance-1-1']),
      }),
    ).toEqual({
      assessment: null,
      criteria: [],
      editedIds: new Set(),
    });

    expect(
      reconcileReadinessAfterAnalysisUpdateState({
        readinessOverlay: {
          analysisFingerprint: 'b'.repeat(64),
          criteria: [
            {
              id: 'acceptance-1-1',
              deliverableId: 'deliverable-1',
              statement: 'Different analysis criterion.',
            },
          ],
        },
        currentAssessment,
        currentCriteria,
        editedIds: new Set(['acceptance-1-1']),
      }),
    ).toEqual({
      assessment: null,
      criteria: [],
      editedIds: new Set(),
    });
  });

  it('preserves applicable edits when matching readiness overlay survives clarification', () => {
    const fingerprint = 'a'.repeat(64);
    const currentCriteria = [
      {
        id: 'acceptance-1-1',
        deliverableId: 'deliverable-1',
        statement: 'Edited criterion that still applies.',
      },
      {
        id: 'acceptance-9-9',
        deliverableId: 'deliverable-removed',
        statement: 'Obsolete criterion edit.',
      },
    ];
    const overlayCriteria = [
      {
        id: 'acceptance-1-1',
        deliverableId: 'deliverable-1',
        statement: 'Approved server text.',
      },
    ];

    const reconciled = reconcileReadinessAfterAnalysisUpdateState({
      readinessOverlay: {
        analysisFingerprint: fingerprint,
        criteria: overlayCriteria,
      },
      currentAssessment: assessment({
        analysisFingerprint: fingerprint,
        acceptanceCriteriaApproved: true,
      }),
      currentCriteria,
      editedIds: new Set(['acceptance-1-1', 'acceptance-9-9']),
    });

    expect(reconciled.criteria).toEqual([currentCriteria[0]]);
    expect(reconciled.editedIds).toEqual(new Set(['acceptance-1-1']));
  });

  it('prevents obsolete edits from reappearing via reused IDs after invalidation or fingerprint change', () => {
    const reusedIncoming = assessment({
      analysisFingerprint: 'b'.repeat(64),
      acceptanceCriteria: [
        {
          id: 'acceptance-1-1',
          deliverableId: 'deliverable-1',
          statement: 'Fresh generated criterion.',
        },
      ],
    });
    const staleCriteria = [
      {
        id: 'acceptance-1-1',
        deliverableId: 'deliverable-1',
        statement: 'Stale edited criterion.',
      },
    ];

    const afterNullInvalidation = applyGeneratedReadinessAssessment({
      nextAssessment: reusedIncoming,
      currentAssessment: null,
      currentCriteria: staleCriteria,
      editedIds: new Set(['acceptance-1-1']),
    });
    expect(afterNullInvalidation.criteria).toEqual(
      reusedIncoming.acceptanceCriteria,
    );
    expect(afterNullInvalidation.editedIds).toEqual(new Set());

    const afterFingerprintChange = applyGeneratedReadinessAssessment({
      nextAssessment: reusedIncoming,
      currentAssessment: assessment({ analysisFingerprint: 'a'.repeat(64) }),
      currentCriteria: staleCriteria,
      editedIds: new Set(['acceptance-1-1']),
    });
    expect(afterFingerprintChange.criteria).toEqual(
      reusedIncoming.acceptanceCriteria,
    );
    expect(afterFingerprintChange.editedIds).toEqual(new Set());

    const sameFingerprint = applyGeneratedReadinessAssessment({
      nextAssessment: reusedIncoming,
      currentAssessment: assessment({ analysisFingerprint: 'b'.repeat(64) }),
      currentCriteria: staleCriteria,
      editedIds: new Set(['acceptance-1-1']),
    });
    expect(sameFingerprint.criteria).toEqual(staleCriteria);
    expect(sameFingerprint.editedIds).toEqual(new Set(['acceptance-1-1']));
    expect(
      retainApplicableEditedCriterionIds(
        staleCriteria,
        reusedIncoming.acceptanceCriteria,
        new Set(['acceptance-1-1', 'missing-id']),
      ),
    ).toEqual(new Set(['acceptance-1-1']));
  });

  it('identifies only remaining blocking questions from readiness or unresolved high-priority requirements', () => {
    const blockingQuestion = {
      id: 'q-budget',
      question: 'What is the budget?',
      whyItMatters: 'Shapes the plan.',
      suggestedAnswers: [],
      priority: 'high' as const,
      requirementIds: ['req-budget'],
    };
    const nonBlockingQuestion = {
      id: 'q-design',
      question: 'Which colors?',
      whyItMatters: 'Visual style.',
      suggestedAnswers: [],
      priority: 'low' as const,
      requirementIds: ['req-design'],
    };
    const partialAnalysis = {
      requirements: [
        {
          id: 'req-budget',
          category: 'budget' as const,
          label: 'Budget',
          status: 'missing' as const,
          value: 'To be confirmed' as const,
        },
        {
          id: 'req-design',
          category: 'design' as const,
          label: 'Design',
          status: 'missing' as const,
          value: 'To be confirmed' as const,
        },
      ],
      clarificationQuestions: [blockingQuestion, nonBlockingQuestion],
    };

    expect(
      blockingClarificationQuestions(
        partialAnalysis,
        assessment({
          status: 'blocked',
          unresolvedDecisions: [
            { requirementId: 'req-budget', classification: 'blocking' },
            { requirementId: 'req-design', classification: 'non_blocking' },
          ],
        }),
      ),
    ).toEqual([blockingQuestion]);

    expect(blockingClarificationQuestions(partialAnalysis, null)).toEqual([
      blockingQuestion,
    ]);
  });
});
