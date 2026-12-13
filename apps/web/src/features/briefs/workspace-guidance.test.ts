import { describe, expect, it } from 'vitest';

import type { ReadinessAssessment } from '../../lib/briefs-api';
import { uiCopy } from '../../lib/language';
import { recommendedWorkspaceStep } from './workspace-guidance';

type GuidanceState = Parameters<typeof recommendedWorkspaceStep>[0];
const state = (overrides: Partial<GuidanceState> = {}): GuidanceState => ({
  analysis: {
    deliverables: [
      {
        id: 'work-1',
        name: 'Video',
        description: 'Edit the video',
        requirementIds: ['req-1'],
      },
    ],
    clarificationQuestions: [
      {
        id: 'question-1',
        question: 'Which music?',
        priority: 'high',
        requirementIds: ['req-2'],
        whyItMatters: 'Sets the style.',
        suggestedAnswers: [],
      },
    ],
  },
  interviewSnapshot: null,
  readinessAssessment: null,
  hasReadinessEdits: false,
  scopeDraft: null,
  ...overrides,
});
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

describe('workspace next action', () => {
  it('starts with unanswered questions and preserves the input state', () => {
    const current = state();
    const before = structuredClone(current);
    expect(recommendedWorkspaceStep(current)).toBe('questions');
    expect(current).toEqual(before);
  });

  it.each([
    ['asking', 'questions'],
    ['reviewing', 'reviewAnswers'],
    ['complete', 'scope'],
  ] as const)('respects the %s interview phase', (phase, expected) => {
    expect(
      recommendedWorkspaceStep(state({ interviewSnapshot: { phase } })),
    ).toBe(expected);
  });

  it('does not force questions when none exist or force scope approval before checking readiness', () => {
    const current = state();
    current.analysis.clarificationQuestions = [];
    expect(recommendedWorkspaceStep(current)).toBe('scope');
    current.readinessAssessment = assessment();
    expect(recommendedWorkspaceStep(current)).toBe('checklist');
  });

  it('suggests reviewing the brief when no work or questions are available', () => {
    expect(
      recommendedWorkspaceStep(
        state({ analysis: { deliverables: [], clarificationQuestions: [] } }),
      ),
    ).toBe('brief');
  });

  it('moves from an agreed plan to a readiness check without changing approvals', () => {
    const current = state({ interviewSnapshot: { phase: 'complete' } });
    current.analysis.scopeOverlay = {
      analysisFingerprint: '0'.repeat(64),
      proposalId: 'proposal-1',
      proposalTitle: 'Video project',
      priorities: [{ requirementId: 'req-1', priority: 'essential' }],
    };
    expect(recommendedWorkspaceStep(current)).toBe('readiness');
  });

  it('returns to scope guidance when an agreement is invalidated', () => {
    expect(
      recommendedWorkspaceStep(
        state({ interviewSnapshot: { phase: 'complete' } }),
      ),
    ).toBe('scope');
  });

  it('distinguishes a sent proposal from agreement without approving anything', () => {
    const current = state({
      interviewSnapshot: { phase: 'complete' },
      scopeDraft: { status: 'awaiting' },
    });
    expect(recommendedWorkspaceStep(current)).toBe('agreement');
    expect(current.scopeDraft?.status).toBe('awaiting');
  });

  it('prioritizes blockers even if the assessment says ready and was approved', () => {
    expect(
      recommendedWorkspaceStep(
        state({
          readinessAssessment: assessment({
            status: 'ready_to_start',
            acceptanceCriteriaApproved: true,
            unresolvedDecisions: [
              { requirementId: 'req-2', classification: 'blocking' },
            ],
          }),
        }),
      ),
    ).toBe('blockers');
  });

  it('requires checklist review after edits or without explicit approval', () => {
    const current = state({
      readinessAssessment: assessment({ status: 'ready_to_start' }),
    });
    expect(recommendedWorkspaceStep(current)).toBe('checklist');
    current.readinessAssessment = assessment({
      status: 'ready_to_start',
      acceptanceCriteriaApproved: true,
    });
    current.hasReadinessEdits = true;
    expect(recommendedWorkspaceStep(current)).toBe('checklist');
  });

  it('suggests sharing only after approval, allowing non-blocking decisions to stay open', () => {
    expect(
      recommendedWorkspaceStep(
        state({
          readinessAssessment: assessment({
            status: 'ready_to_start',
            acceptanceCriteriaApproved: true,
            unresolvedDecisions: [
              { requirementId: 'req-2', classification: 'non_blocking' },
            ],
          }),
        }),
      ),
    ).toBe('share');
  });

  it.each(['english', 'hinglish'] as const)(
    'provides distinct role guidance for every step in %s',
    (language) => {
      for (const step of Object.values(uiCopy[language].workspace.steps)) {
        expect(step.action.length).toBeGreaterThan(0);
        expect(step.freelancer.length).toBeGreaterThan(0);
        expect(step.client.length).toBeGreaterThan(0);
        expect(step.freelancer).not.toBe(step.client);
      }
    },
  );
});
