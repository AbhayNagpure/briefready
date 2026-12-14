import { describe, expect, it } from 'vitest';

import type {
  AnalyzeResponse,
  ReadinessAssessment,
} from '../../lib/briefs-api';
import { uiCopy } from '../../lib/language';
import {
  recommendedWorkspaceStep,
  workspaceProgressStages,
  workspaceStageAction,
} from './workspace-guidance';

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

type ProgressState = Parameters<typeof workspaceProgressStages>[0];

const confirmedRequirement: AnalyzeResponse['requirements'][number] = {
  id: 'req-1',
  category: 'functionality',
  label: 'Video',
  status: 'confirmed',
  value: 'Edit the video',
  evidence: [
    {
      source: 'original_request',
      excerpt: 'Edit the video',
      startIndex: 0,
      endIndex: 14,
    },
  ],
};

const missingRequirement: AnalyzeResponse['requirements'][number] = {
  id: 'req-2',
  category: 'design',
  label: 'Music',
  status: 'missing',
  value: 'To be confirmed',
};

const progressState = (
  overrides: Partial<ProgressState> = {},
): ProgressState => ({
  ...state(),
  analysis: {
    ...state().analysis,
    requirements: [confirmedRequirement, missingRequirement],
  },
  ...overrides,
});

describe('workspace progress stages', () => {
  it('starts on Review brief when no deliverables or questions exist', () => {
    expect(
      workspaceProgressStages(
        progressState({
          analysis: {
            requirements: [],
            deliverables: [],
            clarificationQuestions: [],
          },
        }),
      ),
    ).toEqual([
      { id: 'review', status: 'current' },
      { id: 'questions', status: 'pending' },
      { id: 'scope', status: 'pending' },
      { id: 'readiness', status: 'pending' },
    ]);
  });

  it('marks Review brief completed and Answer questions current when questions remain', () => {
    expect(workspaceProgressStages(progressState())).toEqual([
      { id: 'review', status: 'completed' },
      { id: 'questions', status: 'current' },
      { id: 'scope', status: 'pending' },
      { id: 'readiness', status: 'pending' },
    ]);
  });

  it('marks Answer questions complete only after the interview is completed and reviewed, while keeping unreviewed or empty completions incomplete', () => {
    expect(
      workspaceProgressStages(
        progressState({
          interviewSnapshot: {
            phase: 'reviewing',
            answerHistory: [
              {
                id: 'ans-1',
                questionId: 'question-1',
                question: 'Which music?',
                status: 'answered',
                answer: 'Acoustic guitar',
              },
            ],
            skippedDecisions: [],
          },
        }),
      ),
    ).toEqual([
      { id: 'review', status: 'completed' },
      { id: 'questions', status: 'current' },
      { id: 'scope', status: 'pending' },
      { id: 'readiness', status: 'pending' },
    ]);

    expect(
      workspaceProgressStages(
        progressState({
          interviewSnapshot: {
            phase: 'complete',
            answerHistory: [],
            skippedDecisions: [],
          },
        }),
      ),
    ).toEqual([
      { id: 'review', status: 'completed' },
      { id: 'questions', status: 'pending' },
      { id: 'scope', status: 'current' },
      { id: 'readiness', status: 'pending' },
    ]);

    expect(
      workspaceProgressStages(
        progressState({
          interviewSnapshot: { phase: 'complete' },
          analysis: {
            ...progressState().analysis,
            clarificationQuestions: [],
          },
        }),
      ),
    ).toEqual([
      { id: 'review', status: 'completed' },
      { id: 'questions', status: 'pending' },
      { id: 'scope', status: 'current' },
      { id: 'readiness', status: 'pending' },
    ]);

    expect(
      workspaceProgressStages(
        progressState({
          interviewSnapshot: {
            phase: 'complete',
            answerHistory: [],
            skippedDecisions: [
              {
                requirementId: 'req-2',
                askedAtRevision: 1,
                questionKey: 'which music',
              },
            ],
          },
        }),
      ),
    ).toEqual([
      { id: 'review', status: 'completed' },
      { id: 'questions', status: 'completed' },
      { id: 'scope', status: 'current' },
      { id: 'readiness', status: 'pending' },
    ]);
  });

  it('maps each progress stage click to its corresponding workspace target', () => {
    expect(workspaceStageAction('review', true)).toEqual({
      type: 'section',
      section: 'brief',
    });
    expect(workspaceStageAction('questions', true)).toEqual({
      type: 'clarification',
    });
    expect(workspaceStageAction('questions', false)).toEqual({
      type: 'section',
      section: 'brief',
    });
    expect(workspaceStageAction('scope', true)).toEqual({
      type: 'section',
      section: 'scope',
    });
    expect(workspaceStageAction('readiness', false)).toEqual({
      type: 'section',
      section: 'readiness',
    });
  });

  it('never marks Agree on work completed before scopeOverlay is approved', () => {
    expect(
      workspaceProgressStages(
        progressState({
          interviewSnapshot: { phase: 'complete' },
          scopeDraft: { status: 'awaiting' },
          analysis: {
            requirements: [confirmedRequirement],
            deliverables: state().analysis.deliverables,
            clarificationQuestions: [],
          },
        }),
      ),
    ).toEqual([
      { id: 'review', status: 'completed' },
      { id: 'questions', status: 'completed' },
      { id: 'scope', status: 'current' },
      { id: 'readiness', status: 'pending' },
    ]);
  });

  it('keeps Ready to start current when blockers or unapproved edits exist', () => {
    const withScope: ProgressState['analysis'] = {
      requirements: [confirmedRequirement],
      deliverables: state().analysis.deliverables,
      clarificationQuestions: [],
      scopeOverlay: {
        analysisFingerprint: '0'.repeat(64),
        proposalId: 'proposal-1',
        proposalTitle: 'Video project',
        priorities: [{ requirementId: 'req-1', priority: 'essential' }],
      },
      readinessOverlay: {
        analysisFingerprint: '0'.repeat(64),
        criteria: [],
      },
    };

    expect(
      workspaceProgressStages(
        progressState({
          analysis: withScope,
          readinessAssessment: assessment({
            status: 'ready_to_start',
            acceptanceCriteriaApproved: true,
            unresolvedDecisions: [
              { requirementId: 'req-2', classification: 'blocking' },
            ],
          }),
        }),
      ),
    ).toEqual([
      { id: 'review', status: 'completed' },
      { id: 'questions', status: 'completed' },
      { id: 'scope', status: 'completed' },
      { id: 'readiness', status: 'current' },
    ]);

    expect(
      workspaceProgressStages(
        progressState({
          analysis: withScope,
          hasReadinessEdits: true,
          readinessAssessment: assessment({
            status: 'ready_to_start',
            acceptanceCriteriaApproved: true,
          }),
        }),
      ),
    ).toEqual([
      { id: 'review', status: 'completed' },
      { id: 'questions', status: 'completed' },
      { id: 'scope', status: 'completed' },
      { id: 'readiness', status: 'current' },
    ]);
  });

  it('marks Ready to start completed only after approval with no blockers or edits', () => {
    expect(
      workspaceProgressStages(
        progressState({
          analysis: {
            requirements: [confirmedRequirement],
            deliverables: state().analysis.deliverables,
            clarificationQuestions: [],
            scopeOverlay: {
              analysisFingerprint: '0'.repeat(64),
              proposalId: 'proposal-1',
              proposalTitle: 'Video project',
              priorities: [{ requirementId: 'req-1', priority: 'essential' }],
            },
            readinessOverlay: {
              analysisFingerprint: '0'.repeat(64),
              criteria: [],
            },
          },
          readinessAssessment: assessment({
            status: 'ready_to_start',
            acceptanceCriteriaApproved: true,
          }),
        }),
      ),
    ).toEqual([
      { id: 'review', status: 'completed' },
      { id: 'questions', status: 'completed' },
      { id: 'scope', status: 'completed' },
      { id: 'readiness', status: 'completed' },
    ]);
  });
});
