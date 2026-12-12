import { describe, expect, it } from 'vitest';

import type { AnalyzeResponse } from './analyze.js';
import { TO_BE_CONFIRMED } from './common.js';
import {
  DEFAULT_INTERVIEW_QUESTION_TURN_LIMIT,
  interviewActionSchema,
  interviewNextRequestSchema,
  interviewNextResponseSchema,
  interviewPhaseSchema,
  interviewSnapshotSchema,
  MAX_INTERVIEW_QUESTION_ACTIVATIONS,
  type InterviewAction,
  type InterviewPhase,
  type InterviewSnapshot,
} from './interview.js';

const originalRequest = 'Build a booking website.';
const missingField = { status: 'missing', value: TO_BE_CONFIRMED } as const;
const questions: AnalyzeResponse['clarificationQuestions'] = [
  {
    id: 'question-1',
    question: 'How should customers make a booking?',
    whyItMatters: 'This answer changes the required work.',
    suggestedAnswers: [],
    priority: 'high',
    requirementIds: ['requirement-1'],
  },
  {
    id: 'question-2',
    question: 'What booking details should customers provide?',
    whyItMatters: 'This answer defines the booking information.',
    suggestedAnswers: [],
    priority: 'medium',
    requirementIds: ['requirement-1'],
  },
];

const createAnalysis = ({
  resolved = false,
  clarificationQuestions = resolved ? [] : [...questions],
}: {
  resolved?: boolean;
  clarificationQuestions?: AnalyzeResponse['clarificationQuestions'];
} = {}): AnalyzeResponse => ({
  language: 'english',
  originalRequest,
  brief: {
    projectName: missingField,
    summary: missingField,
    objectives: missingField,
    targetAudience: missingField,
    scope: missingField,
    exclusions: missingField,
    functionality: missingField,
    design: missingField,
    content: missingField,
    responsibilities: missingField,
    constraints: missingField,
    timeline: missingField,
    budget: missingField,
    successCriteria: missingField,
  },
  requirements: [
    resolved
      ? {
          id: 'requirement-1',
          category: 'functionality',
          label: 'Required functionality',
          status: 'confirmed',
          value: 'Customers choose a date and submit their details.',
          evidence: [
            {
              source: 'client_answer',
              clientAnswerId: 'client-answer-1',
              excerpt:
                'Customers should choose a date and submit their details.',
            },
          ],
        }
      : {
          id: 'requirement-1',
          category: 'functionality',
          label: 'Required functionality',
          status: 'missing',
          value: TO_BE_CONFIRMED,
        },
    {
      id: 'requirement-2',
      category: 'project_overview',
      label: 'Project overview',
      status: 'confirmed',
      value: originalRequest,
      evidence: [
        {
          source: 'original_request',
          excerpt: originalRequest,
          startIndex: 0,
          endIndex: originalRequest.length,
        },
      ],
    },
  ],
  deliverables: [
    {
      id: 'deliverable-2',
      name: 'Booking website',
      description: originalRequest,
      requirementIds: ['requirement-2'],
    },
  ],
  clarificationQuestions,
});

const activeReference = {
  requirementId: 'requirement-1',
  askedAtRevision: 1,
} as const;

const skippedActiveReference = {
  ...activeReference,
  questionKey: 'how should customers make a booking',
} as const;

const createSnapshot = (
  overrides: Partial<InterviewSnapshot> = {},
): InterviewSnapshot => ({
  phase: 'asking',
  revision: 1,
  activeRequirementId: 'requirement-1',
  activeQuestionId: 'question-1',
  askedDecisions: [activeReference],
  skippedDecisions: [],
  answerHistory: [],
  ...overrides,
});

const answerAction: InterviewAction = {
  type: 'answer',
  requirementId: 'requirement-1',
  response: {
    questionId: 'question-1',
    question: 'How should customers make a booking?',
    status: 'answered',
    answer: 'Customers should choose a date and submit their details.',
  },
};

const skipAction: InterviewAction = {
  type: 'skip',
  requirementId: 'requirement-1',
  response: {
    questionId: 'question-1',
    question: 'How should customers make a booking?',
    status: 'skipped',
  },
};

const actions: Record<InterviewAction['type'], InterviewAction> = {
  start: { type: 'start', answerHistory: [] },
  answer: answerAction,
  skip: skipAction,
  finish: { type: 'finish' },
  resume: { type: 'resume' },
  accept: { type: 'accept' },
};

const requestFor = (
  action: InterviewAction,
  snapshot: InterviewSnapshot | null = createSnapshot(),
  previousAnalysis = createAnalysis(),
) => ({
  previousAnalysis,
  snapshot,
  expectedRevision: snapshot?.revision ?? 0,
  action,
});

describe('adaptive interview contracts', () => {
  it('defines the three interview phases and six actions', () => {
    expect(interviewPhaseSchema.options).toEqual([
      'asking',
      'reviewing',
      'complete',
    ]);
    expect(interviewPhaseSchema.safeParse('paused').success).toBe(false);

    Object.values(actions).forEach((action) => {
      expect(interviewActionSchema.safeParse(action).success).toBe(true);
    });
  });

  it('keeps the operational default server-owned and enforces only the absolute schema bound', () => {
    expect(DEFAULT_INTERVIEW_QUESTION_TURN_LIMIT).toBe(15);
    expect(MAX_INTERVIEW_QUESTION_ACTIVATIONS).toBe(50);

    const askedDecisions = Array.from(
      { length: MAX_INTERVIEW_QUESTION_ACTIVATIONS + 1 },
      (_, askedAtRevision) => ({
        requirementId: 'requirement-1',
        askedAtRevision: askedAtRevision + 1,
      }),
    );

    expect(
      interviewSnapshotSchema.safeParse(
        createSnapshot({
          revision: MAX_INTERVIEW_QUESTION_ACTIVATIONS + 1,
          askedDecisions,
          activeQuestionId: 'question-2',
        }),
      ).success,
    ).toBe(false);
    expect(
      interviewSnapshotSchema.safeParse({
        ...createSnapshot(),
        questionTurnLimit: 50,
      }).success,
    ).toBe(false);
  });

  it('requires both active references only while asking', () => {
    expect(interviewSnapshotSchema.safeParse(createSnapshot()).success).toBe(
      true,
    );
    expect(
      interviewSnapshotSchema.safeParse(createSnapshot({ phase: 'reviewing' }))
        .success,
    ).toBe(false);
    expect(
      interviewSnapshotSchema.safeParse(
        createSnapshot({ activeQuestionId: null }),
      ).success,
    ).toBe(false);
    expect(
      interviewSnapshotSchema.safeParse(
        createSnapshot({
          phase: 'complete',
          activeRequirementId: null,
          activeQuestionId: null,
        }),
      ).success,
    ).toBe(true);
  });

  it('requires positive safe revision values for initialized snapshots', () => {
    expect(
      interviewSnapshotSchema.safeParse(
        createSnapshot({
          revision: Number.MAX_SAFE_INTEGER,
          askedDecisions: [
            {
              ...activeReference,
              askedAtRevision: Number.MAX_SAFE_INTEGER,
            },
          ],
        }),
      ).success,
    ).toBe(true);
    expect(
      interviewSnapshotSchema.safeParse(
        createSnapshot({ revision: Number.MAX_SAFE_INTEGER + 1 }),
      ).success,
    ).toBe(false);
    expect(
      interviewSnapshotSchema.safeParse(createSnapshot({ revision: 0 }))
        .success,
    ).toBe(false);
    expect(
      interviewSnapshotSchema.safeParse(createSnapshot({ revision: 1.5 }))
        .success,
    ).toBe(false);
    expect(
      interviewSnapshotSchema.safeParse(
        createSnapshot({
          askedDecisions: [{ ...activeReference, askedAtRevision: 0 }],
        }),
      ).success,
    ).toBe(false);
  });

  it('uses each activation revision once while allowing follow-ups for the same requirement', () => {
    const followUp = {
      requirementId: 'requirement-1',
      askedAtRevision: 2,
    };
    expect(
      interviewSnapshotSchema.safeParse(
        createSnapshot({
          revision: 2,
          activeQuestionId: 'question-2',
          askedDecisions: [activeReference, followUp],
        }),
      ).success,
    ).toBe(true);
    expect(
      interviewSnapshotSchema.safeParse(
        createSnapshot({
          revision: 2,
          activeQuestionId: 'question-2',
          askedDecisions: [
            activeReference,
            { requirementId: 'requirement-other', askedAtRevision: 1 },
            followUp,
          ],
        }),
      ).success,
    ).toBe(false);
  });

  it('does not use regenerated question IDs as durable occurrence identity', () => {
    const regeneratedQuestion: AnalyzeResponse['clarificationQuestions'][number] =
      {
        id: 'question-1',
        question: 'What booking details should customers provide?',
        whyItMatters: 'This answer defines the booking information.',
        suggestedAnswers: [],
        priority: 'medium',
        requirementIds: ['requirement-1'],
      };
    const analysis = createAnalysis({
      clarificationQuestions: [regeneratedQuestion],
    });
    const snapshot = createSnapshot({
      revision: 2,
      askedDecisions: [
        activeReference,
        { requirementId: 'requirement-1', askedAtRevision: 2 },
      ],
    });
    const action: InterviewAction = {
      type: 'answer',
      requirementId: 'requirement-1',
      response: {
        questionId: regeneratedQuestion.id,
        question: regeneratedQuestion.question,
        status: 'answered',
        answer: 'Ask for a name and preferred date.',
      },
    };

    expect(
      interviewNextRequestSchema.safeParse(
        requestFor(action, snapshot, analysis),
      ).success,
    ).toBe(true);
    expect(
      interviewSnapshotSchema.safeParse({
        ...createSnapshot(),
        askedDecisions: [{ ...activeReference, questionId: 'question-1' }],
      }).success,
    ).toBe(false);
  });

  it.each(['answer', 'skip', 'finish', 'resume', 'accept'] as const)(
    'rejects %s before the interview is initialized',
    (type) => {
      expect(
        interviewNextRequestSchema.safeParse(requestFor(actions[type], null))
          .success,
      ).toBe(false);
    },
  );

  it('accepts start for initial analyses with or without unresolved questions', () => {
    const resolvedAnalysis = createAnalysis({ resolved: true });
    const existingAnswer = {
      id: 'client-answer-1',
      ...answerAction.response,
    };
    const startWithHistory: InterviewAction = {
      type: 'start',
      answerHistory: [existingAnswer],
    };
    const reviewingSnapshot = createSnapshot({
      phase: 'reviewing',
      activeRequirementId: null,
      activeQuestionId: null,
      askedDecisions: [],
      answerHistory: [existingAnswer],
    });

    expect(
      interviewNextRequestSchema.safeParse(requestFor(actions.start, null))
        .success,
    ).toBe(true);
    expect(
      interviewNextRequestSchema.safeParse(
        requestFor(actions.start, null, resolvedAnalysis),
      ).success,
    ).toBe(false);
    expect(
      interviewNextRequestSchema.safeParse(
        requestFor(startWithHistory, null, resolvedAnalysis),
      ).success,
    ).toBe(true);
    expect(
      interviewNextResponseSchema.safeParse({
        analysis: resolvedAnalysis,
        snapshot: reviewingSnapshot,
      }).success,
    ).toBe(true);
    expect(
      interviewNextRequestSchema.safeParse(
        requestFor(actions.resume, reviewingSnapshot, resolvedAnalysis),
      ).success,
    ).toBe(false);
  });

  const allowedActions: Record<InterviewPhase, InterviewAction['type'][]> = {
    asking: ['answer', 'skip', 'finish'],
    reviewing: ['resume', 'accept'],
    complete: [],
  };
  const phaseActionCases = (
    Object.keys(allowedActions) as InterviewPhase[]
  ).flatMap((phase) =>
    Object.keys(actions).map(
      (type) =>
        [
          phase,
          type as InterviewAction['type'],
          allowedActions[phase].includes(type as InterviewAction['type']),
        ] as const,
    ),
  );

  it.each(phaseActionCases)(
    '%s phase action %s allowed: %s',
    (phase, type, allowed) => {
      const snapshot = createSnapshot(
        phase === 'asking'
          ? {}
          : {
              phase,
              activeRequirementId: null,
              activeQuestionId: null,
            },
      );

      expect(
        interviewNextRequestSchema.safeParse(
          requestFor(actions[type], snapshot),
        ).success,
      ).toBe(allowed);
    },
  );

  it('requires answer and skip actions to match the active question exactly', () => {
    expect(
      interviewNextRequestSchema.safeParse(requestFor(answerAction)).success,
    ).toBe(true);
    expect(
      interviewNextRequestSchema.safeParse(
        requestFor({
          ...answerAction,
          response: {
            ...answerAction.response,
            questionId: 'question-2',
            question: 'What booking details should customers provide?',
          },
        }),
      ).success,
    ).toBe(false);
  });

  it('rejects mismatched revisions and malformed occurrence history', () => {
    expect(
      interviewNextRequestSchema.safeParse({
        ...requestFor(answerAction),
        expectedRevision: 0,
      }).success,
    ).toBe(false);
    expect(
      interviewSnapshotSchema.safeParse(
        createSnapshot({
          skippedDecisions: [
            {
              requirementId: 'requirement-1',
              askedAtRevision: 2,
              questionKey: 'booking details',
            },
          ],
        }),
      ).success,
    ).toBe(false);
    expect(
      interviewSnapshotSchema.safeParse(
        createSnapshot({
          askedDecisions: [
            { requirementId: 'requirement-1', askedAtRevision: 2 },
          ],
        }),
      ).success,
    ).toBe(false);
  });

  it('preserves bounded answer evidence without truncation', () => {
    const historicalAnswer = (index: number) => ({
      id: `client-answer-${index + 1}`,
      questionId: `historic-question-${index + 1}`,
      question: `Historic question ${index + 1}?`,
      status: 'answered' as const,
      answer: `Historic answer ${index + 1}.`,
    });
    const answerHistory = Array.from({ length: 50 }, (_, index) =>
      historicalAnswer(index),
    );

    expect(
      interviewSnapshotSchema.parse(createSnapshot({ answerHistory }))
        .answerHistory,
    ).toEqual(answerHistory);
    expect(
      interviewSnapshotSchema.safeParse(
        createSnapshot({
          answerHistory: [
            ...answerHistory,
            { ...historicalAnswer(0), id: '51' },
          ],
        }),
      ).success,
    ).toBe(false);
    expect(
      interviewSnapshotSchema.safeParse(
        createSnapshot({
          answerHistory: [historicalAnswer(0), historicalAnswer(0)],
        }),
      ).success,
    ).toBe(false);
  });

  it('allows a skipped requirement to be resolved by a later validated answer', () => {
    expect(
      interviewNextResponseSchema.safeParse({
        analysis: createAnalysis({ resolved: true }),
        snapshot: createSnapshot({
          phase: 'reviewing',
          revision: 1,
          activeRequirementId: null,
          activeQuestionId: null,
          skippedDecisions: [skippedActiveReference],
          answerHistory: [
            {
              id: 'client-answer-1',
              ...answerAction.response,
            },
          ],
        }),
      }).success,
    ).toBe(true);
  });

  it('rejects unknown, confirmed and mismatched active references', () => {
    const invalidSnapshots = [
      createSnapshot({
        activeRequirementId: 'requirement-unknown',
        askedDecisions: [
          { requirementId: 'requirement-unknown', askedAtRevision: 1 },
        ],
      }),
      createSnapshot({
        activeRequirementId: 'requirement-2',
        askedDecisions: [
          { requirementId: 'requirement-2', askedAtRevision: 1 },
        ],
      }),
      createSnapshot({ activeQuestionId: 'question-unknown' }),
    ];

    invalidSnapshots.forEach((snapshot) => {
      expect(
        interviewNextResponseSchema.safeParse({
          analysis: createAnalysis(),
          snapshot,
        }).success,
      ).toBe(false);
    });
  });
});
