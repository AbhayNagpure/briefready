import { describe, expect, it } from 'vitest';

import type { AnalyzeResponse } from '../../contracts/http/analyze.js';
import type { ClarifyResponse } from '../../contracts/http/clarify.js';
import { TO_BE_CONFIRMED } from '../../contracts/http/common.js';
import type {
  InterviewAction,
  InterviewNextRequest,
  InterviewSnapshot,
} from '../../contracts/http/interview.js';
import type { Requirement } from '../../contracts/http/requirements.js';
import {
  InterviewTransitionError,
  transitionInterview,
} from './interview.service.js';

const originalRequest = 'Build a booking website.';
const missingField = { status: 'missing', value: TO_BE_CONFIRMED } as const;

const missingRequirement = (id: string): Requirement => ({
  id,
  category: 'functionality',
  label: 'Required functionality',
  status: 'missing',
  value: TO_BE_CONFIRMED,
});

const confirmedRequirement = (
  id: string,
  value: string,
  clientAnswerId: string,
): Requirement => ({
  id,
  category: 'functionality',
  label: 'Required functionality',
  status: 'confirmed',
  value,
  evidence: [{ source: 'client_answer', clientAnswerId, excerpt: value }],
});

const confirmedOriginalRequirement = (id: string): Requirement => ({
  id,
  category: 'project_overview',
  label: 'Project request',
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
});

const question = (
  id: string,
  requirementId: string,
  priority: 'high' | 'medium' | 'low',
  text: string,
): AnalyzeResponse['clarificationQuestions'][number] => ({
  id,
  question: text,
  whyItMatters: 'This answer changes the required work.',
  suggestedAnswers: [],
  priority,
  requirementIds: [requirementId],
});

const defaultRequirements = [
  missingRequirement('requirement-1'),
  missingRequirement('requirement-2'),
  missingRequirement('requirement-3'),
];
const defaultQuestions: AnalyzeResponse['clarificationQuestions'] = [
  question(
    'question-low',
    'requirement-1',
    'low',
    'What optional details are needed?',
  ),
  question(
    'question-high-first',
    'requirement-2',
    'high',
    'How should customers make a booking?',
  ),
  question(
    'question-high-second',
    'requirement-3',
    'high',
    'Who will manage incoming bookings?',
  ),
];

const createAnalysis = ({
  requirements = defaultRequirements,
  clarificationQuestions = defaultQuestions,
}: {
  requirements?: Requirement[];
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
  requirements,
  deliverables: [],
  clarificationQuestions,
});

const startRequest = (
  analysis = createAnalysis(),
  answerHistory: InterviewSnapshot['answerHistory'] = [],
): InterviewNextRequest => ({
  previousAnalysis: analysis,
  snapshot: null,
  expectedRevision: 0,
  action: { type: 'start', answerHistory },
});

const requestFor = (
  analysis: AnalyzeResponse,
  snapshot: InterviewSnapshot,
  action: InterviewAction,
): InterviewNextRequest => ({
  previousAnalysis: analysis,
  snapshot,
  expectedRevision: snapshot.revision,
  action,
});

type AnswerAction = Extract<InterviewAction, { type: 'answer' }>;

const answerActionFor = (
  analysis: AnalyzeResponse,
  snapshot: InterviewSnapshot,
  answer = 'Customers choose a date and submit their details.',
): AnswerAction => {
  const activeQuestion = analysis.clarificationQuestions.find(
    ({ id }) => id === snapshot.activeQuestionId,
  );
  if (activeQuestion === undefined || snapshot.activeRequirementId === null) {
    throw new Error('Test fixture requires an active question.');
  }

  return {
    type: 'answer',
    requirementId: snapshot.activeRequirementId,
    response: {
      questionId: activeQuestion.id,
      question: activeQuestion.question,
      status: 'answered',
      answer,
    },
  };
};

const clarificationResultFor = (
  analysis: AnalyzeResponse,
  snapshot: InterviewSnapshot,
  action: AnswerAction,
  id = 'client-answer-1',
): ClarifyResponse => ({
  analysis,
  answerHistory: [
    ...snapshot.answerHistory,
    {
      id,
      ...action.response,
    },
  ],
});

const skipActionFor = (
  analysis: AnalyzeResponse,
  snapshot: InterviewSnapshot,
) => {
  const activeQuestion = analysis.clarificationQuestions.find(
    ({ id }) => id === snapshot.activeQuestionId,
  );
  if (activeQuestion === undefined || snapshot.activeRequirementId === null) {
    throw new Error('Test fixture requires an active question.');
  }

  return {
    type: 'skip' as const,
    requirementId: snapshot.activeRequirementId,
    response: {
      questionId: activeQuestion.id,
      question: activeQuestion.question,
      status: 'skipped' as const,
    },
  };
};

describe('transitionInterview', () => {
  it('starts with the highest-priority question and uses source order as the tie-breaker', () => {
    const input = startRequest();
    const originalInput = structuredClone(input);

    const first = transitionInterview(input);
    const repeated = transitionInterview(input);

    expect(first).toEqual(repeated);
    expect(first.snapshot).toMatchObject({
      phase: 'asking',
      revision: 1,
      activeRequirementId: 'requirement-2',
      activeQuestionId: 'question-high-first',
      askedDecisions: [{ requirementId: 'requirement-2', askedAtRevision: 1 }],
    });
    expect(input).toEqual(originalInput);
  });

  it('starts in review when no eligible question exists', () => {
    const analysis = createAnalysis({ clarificationQuestions: [] });

    expect(transitionInterview(startRequest(analysis))).toEqual({
      analysis,
      snapshot: {
        phase: 'reviewing',
        revision: 1,
        activeRequirementId: null,
        activeQuestionId: null,
        askedDecisions: [],
        skippedDecisions: [],
        answerHistory: [],
      },
    });
  });

  it('rejects actions before start and rejects starting an existing interview', () => {
    const analysis = createAnalysis();
    const initial = startRequest(analysis);
    const invalidInitial: InterviewNextRequest = {
      ...initial,
      action: {
        type: 'finish',
      },
    };

    expect(() => transitionInterview(invalidInitial)).toThrow(
      InterviewTransitionError,
    );

    const started = transitionInterview(initial);
    expect(() =>
      transitionInterview(
        requestFor(analysis, started.snapshot, {
          type: 'start',
          answerHistory: [],
        }),
      ),
    ).toThrow(InterviewTransitionError);
  });

  it('applies a validated answer result and activates the next eligible question', () => {
    const analysis = createAnalysis();
    const started = transitionInterview(startRequest(analysis));
    const action = answerActionFor(analysis, started.snapshot);
    const updatedAnalysis = createAnalysis({
      requirements: [
        missingRequirement('requirement-1'),
        confirmedRequirement(
          'requirement-2',
          action.response.answer,
          'client-answer-1',
        ),
        missingRequirement('requirement-3'),
      ],
      clarificationQuestions: [defaultQuestions[0], defaultQuestions[2]].filter(
        (item): item is AnalyzeResponse['clarificationQuestions'][number] =>
          item !== undefined,
      ),
    });
    const clarificationResult = clarificationResultFor(
      updatedAnalysis,
      started.snapshot,
      action,
    );

    const result = transitionInterview(
      requestFor(analysis, started.snapshot, action),
      { clarificationResult },
    );

    expect(result.snapshot).toMatchObject({
      phase: 'asking',
      revision: 2,
      activeRequirementId: 'requirement-3',
      activeQuestionId: 'question-high-second',
      askedDecisions: [
        { requirementId: 'requirement-2', askedAtRevision: 1 },
        { requirementId: 'requirement-3', askedAtRevision: 2 },
      ],
    });
    expect(result.snapshot.answerHistory).toEqual(
      clarificationResult.answerHistory,
    );
    expect(result.analysis).toEqual(updatedAnalysis);
  });

  it('rejects missing, unrelated or destructive clarification results', () => {
    const analysis = createAnalysis();
    const started = transitionInterview(startRequest(analysis));
    const action = answerActionFor(analysis, started.snapshot);
    const validResult = clarificationResultFor(
      analysis,
      started.snapshot,
      action,
    );
    const request = requestFor(analysis, started.snapshot, action);

    expect(() => transitionInterview(request)).toThrow(
      InterviewTransitionError,
    );
    expect(() =>
      transitionInterview(request, {
        clarificationResult: {
          ...validResult,
          answerHistory: [
            {
              ...validResult.answerHistory[0]!,
              answer: 'A different answer.',
            },
          ],
        },
      }),
    ).toThrow(InterviewTransitionError);

    const previousAnswer = {
      id: 'client-answer-previous',
      questionId: 'question-previous',
      question: 'Previous question?',
      status: 'answered' as const,
      answer: 'Previous answer.',
    };
    const snapshotWithHistory = {
      ...started.snapshot,
      answerHistory: [previousAnswer],
    };
    const actionWithHistory = answerActionFor(analysis, snapshotWithHistory);
    expect(() =>
      transitionInterview(
        requestFor(analysis, snapshotWithHistory, actionWithHistory),
        {
          clarificationResult: clarificationResultFor(
            analysis,
            { ...snapshotWithHistory, answerHistory: [] },
            actionWithHistory,
          ),
        },
      ),
    ).toThrow(InterviewTransitionError);
  });

  it('skips without resolving requirements and moves to review when all decisions are skipped', () => {
    const analysis = createAnalysis();
    const started = transitionInterview(startRequest(analysis));
    const firstSkip = transitionInterview(
      requestFor(
        analysis,
        started.snapshot,
        skipActionFor(analysis, started.snapshot),
      ),
    );
    const secondSkip = transitionInterview(
      requestFor(
        analysis,
        firstSkip.snapshot,
        skipActionFor(analysis, firstSkip.snapshot),
      ),
    );
    const thirdSkip = transitionInterview(
      requestFor(
        analysis,
        secondSkip.snapshot,
        skipActionFor(analysis, secondSkip.snapshot),
      ),
    );

    expect(firstSkip.snapshot.activeRequirementId).toBe('requirement-3');
    expect(secondSkip.snapshot.activeRequirementId).toBe('requirement-1');
    expect(thirdSkip.snapshot).toMatchObject({
      phase: 'reviewing',
      revision: 4,
      activeRequirementId: null,
      activeQuestionId: null,
    });
    expect(thirdSkip.analysis.requirements).toEqual(analysis.requirements);
    expect(thirdSkip.snapshot.skippedDecisions).toEqual([
      {
        requirementId: 'requirement-2',
        askedAtRevision: 1,
        questionKey: 'how should customers make a booking',
      },
      {
        requirementId: 'requirement-3',
        askedAtRevision: 2,
        questionKey: 'who will manage incoming bookings',
      },
      {
        requirementId: 'requirement-1',
        askedAtRevision: 3,
        questionKey: 'what optional details are needed',
      },
    ]);
  });

  it('supports finish, resume and accept with one revision per transition', () => {
    const analysis = createAnalysis();
    const started = transitionInterview(startRequest(analysis));
    const reviewing = transitionInterview(
      requestFor(analysis, started.snapshot, { type: 'finish' }),
    );
    const resumed = transitionInterview(
      requestFor(analysis, reviewing.snapshot, { type: 'resume' }),
    );
    const reviewingAgain = transitionInterview(
      requestFor(analysis, resumed.snapshot, { type: 'finish' }),
    );
    const completed = transitionInterview(
      requestFor(analysis, reviewingAgain.snapshot, { type: 'accept' }),
    );

    expect(reviewing.snapshot).toMatchObject({
      phase: 'reviewing',
      revision: 2,
    });
    expect(resumed.snapshot).toMatchObject({
      phase: 'asking',
      revision: 3,
      activeRequirementId: 'requirement-2',
    });
    expect(reviewingAgain.snapshot).toMatchObject({
      phase: 'reviewing',
      revision: 4,
    });
    expect(completed.snapshot).toMatchObject({
      phase: 'complete',
      revision: 5,
      activeRequirementId: null,
      activeQuestionId: null,
    });
  });

  it('rejects actions that are invalid for the current phase', () => {
    const analysis = createAnalysis();
    const started = transitionInterview(startRequest(analysis));
    const reviewing = transitionInterview(
      requestFor(analysis, started.snapshot, { type: 'finish' }),
    );
    const completed = transitionInterview(
      requestFor(analysis, reviewing.snapshot, { type: 'accept' }),
    );

    expect(() =>
      transitionInterview(
        requestFor(analysis, started.snapshot, { type: 'accept' }),
      ),
    ).toThrow(InterviewTransitionError);
    expect(() =>
      transitionInterview(
        requestFor(analysis, completed.snapshot, { type: 'resume' }),
      ),
    ).toThrow(InterviewTransitionError);
  });

  it('lets resume reconsider skipped decisions without deleting skip history', () => {
    const analysis = createAnalysis({
      requirements: [missingRequirement('requirement-1')],
      clarificationQuestions: [defaultQuestions[0]!],
    });
    const started = transitionInterview(startRequest(analysis));
    const skipped = transitionInterview(
      requestFor(
        analysis,
        started.snapshot,
        skipActionFor(analysis, started.snapshot),
      ),
    );
    const resumed = transitionInterview(
      requestFor(analysis, skipped.snapshot, { type: 'resume' }),
    );

    expect(skipped.snapshot.phase).toBe('reviewing');
    expect(resumed.snapshot).toMatchObject({
      phase: 'asking',
      revision: 3,
      activeRequirementId: 'requirement-1',
      activeQuestionId: 'question-low',
    });
    expect(resumed.snapshot.skippedDecisions).toEqual(
      skipped.snapshot.skippedDecisions,
    );
  });

  it('allows a meaningful follow-up after a skipped requirement is resumed and partially answered', () => {
    const initialQuestion = question(
      'question-initial',
      'requirement-1',
      'high',
      'Which booking details are needed?',
    );
    const analysis = createAnalysis({
      requirements: [missingRequirement('requirement-1')],
      clarificationQuestions: [initialQuestion],
    });
    const started = transitionInterview(startRequest(analysis));
    const skipped = transitionInterview(
      requestFor(
        analysis,
        started.snapshot,
        skipActionFor(analysis, started.snapshot),
      ),
    );
    const resumed = transitionInterview(
      requestFor(analysis, skipped.snapshot, { type: 'resume' }),
    );
    const answer = answerActionFor(
      analysis,
      resumed.snapshot,
      'Ask for the preferred date; the other details are undecided.',
    );
    const followUp = question(
      'question-follow-up',
      'requirement-1',
      'medium',
      'What contact details should customers provide?',
    );
    const updatedAnalysis = createAnalysis({
      requirements: [missingRequirement('requirement-1')],
      clarificationQuestions: [initialQuestion, followUp],
    });

    const result = transitionInterview(
      requestFor(analysis, resumed.snapshot, answer),
      {
        clarificationResult: clarificationResultFor(
          updatedAnalysis,
          resumed.snapshot,
          answer,
        ),
      },
    );

    expect(result.snapshot).toMatchObject({
      phase: 'asking',
      revision: 4,
      activeRequirementId: 'requirement-1',
      activeQuestionId: 'question-follow-up',
      askedDecisions: [
        { requirementId: 'requirement-1', askedAtRevision: 1 },
        { requirementId: 'requirement-1', askedAtRevision: 3 },
        { requirementId: 'requirement-1', askedAtRevision: 4 },
      ],
    });
  });

  it('does not automatically repeat a skipped question that targets multiple requirements', () => {
    const sharedQuestion = {
      ...question(
        'question-shared',
        'requirement-1',
        'high',
        'Which booking details are needed?',
      ),
      requirementIds: ['requirement-1', 'requirement-2'],
    };
    const otherQuestion = question(
      'question-other',
      'requirement-3',
      'medium',
      'Who will review each booking?',
    );
    const analysis = createAnalysis({
      requirements: [
        missingRequirement('requirement-1'),
        missingRequirement('requirement-2'),
        missingRequirement('requirement-3'),
      ],
      clarificationQuestions: [sharedQuestion, otherQuestion],
    });
    const started = transitionInterview(startRequest(analysis));
    const firstSkip = transitionInterview(
      requestFor(
        analysis,
        started.snapshot,
        skipActionFor(analysis, started.snapshot),
      ),
    );
    const secondSkip = transitionInterview(
      requestFor(
        analysis,
        firstSkip.snapshot,
        skipActionFor(analysis, firstSkip.snapshot),
      ),
    );

    expect(firstSkip.snapshot.activeQuestionId).toBe('question-other');
    expect(secondSkip.snapshot).toMatchObject({
      phase: 'reviewing',
      revision: 3,
      activeRequirementId: null,
      activeQuestionId: null,
    });

    const resumed = transitionInterview(
      requestFor(analysis, secondSkip.snapshot, { type: 'resume' }),
    );
    expect(resumed.snapshot).toMatchObject({
      phase: 'asking',
      revision: 4,
      activeQuestionId: 'question-shared',
    });
  });

  it('preserves existing answer evidence and rejects colliding answer IDs', () => {
    const previousAnswer = {
      id: 'client-answer-1',
      questionId: 'question-previous',
      question: 'Which booking method was approved?',
      status: 'answered' as const,
      answer: 'Customers will request a booking by email.',
    };
    const nextQuestion = question(
      'question-next',
      'requirement-next',
      'high',
      'Who will reply to booking requests?',
    );
    const analysis = createAnalysis({
      requirements: [
        confirmedRequirement(
          'requirement-confirmed',
          previousAnswer.answer,
          previousAnswer.id,
        ),
        missingRequirement('requirement-next'),
      ],
      clarificationQuestions: [nextQuestion],
    });

    const started = transitionInterview(
      startRequest(analysis, [previousAnswer]),
    );
    expect(started.snapshot.answerHistory).toEqual([previousAnswer]);
    expect(() => transitionInterview(startRequest(analysis))).toThrowError(
      expect.objectContaining({ code: 'INVALID_INTERVIEW_TRANSITION' }),
    );

    const answer = answerActionFor(analysis, started.snapshot);
    expect(() =>
      transitionInterview(requestFor(analysis, started.snapshot, answer), {
        clarificationResult: clarificationResultFor(
          analysis,
          started.snapshot,
          answer,
          previousAnswer.id,
        ),
      }),
    ).toThrowError(
      expect.objectContaining({ code: 'INVALID_INTERVIEW_TRANSITION' }),
    );
  });

  it('returns to review at the default 15-activation limit', () => {
    const requirements = Array.from({ length: 6 }, (_, index) =>
      missingRequirement(`requirement-${index + 1}`),
    );
    const currentQuestion = question(
      'question-current',
      'requirement-5',
      'high',
      'Which booking details are needed?',
    );
    const analysis = createAnalysis({
      requirements,
      clarificationQuestions: [
        currentQuestion,
        question(
          'question-new-decision',
          'requirement-6',
          'high',
          'Who will review booking requests?',
        ),
      ],
    });
    const askedDecisions = Array.from({ length: 15 }, (_, index) => ({
      requirementId: `requirement-${Math.floor(index / 3) + 1}`,
      askedAtRevision: index + 1,
    }));
    const snapshot: InterviewSnapshot = {
      phase: 'asking',
      revision: 15,
      activeRequirementId: 'requirement-5',
      activeQuestionId: currentQuestion.id,
      askedDecisions,
      skippedDecisions: [],
      answerHistory: [],
    };

    const result = transitionInterview(
      requestFor(analysis, snapshot, skipActionFor(analysis, snapshot)),
    );

    expect(result.snapshot).toMatchObject({
      phase: 'reviewing',
      revision: 16,
      askedDecisions,
    });

    const resumeRequest = requestFor(analysis, result.snapshot, {
      type: 'resume',
    });
    const originalResumeRequest = structuredClone(resumeRequest);
    expect(transitionInterview(resumeRequest)).toMatchObject({
      snapshot: {
        phase: 'reviewing',
        revision: 17,
        activeRequirementId: null,
        activeQuestionId: null,
      },
    });
    expect(resumeRequest).toEqual(originalResumeRequest);
  });

  it('rejects unsafe revision increments and invalid server limits', () => {
    const analysis = createAnalysis({
      requirements: [missingRequirement('requirement-1')],
      clarificationQuestions: [defaultQuestions[0]!],
    });
    const snapshot: InterviewSnapshot = {
      phase: 'asking',
      revision: Number.MAX_SAFE_INTEGER,
      activeRequirementId: 'requirement-1',
      activeQuestionId: 'question-low',
      askedDecisions: [
        {
          requirementId: 'requirement-1',
          askedAtRevision: Number.MAX_SAFE_INTEGER,
        },
      ],
      skippedDecisions: [],
      answerHistory: [],
    };

    expect(() =>
      transitionInterview(requestFor(analysis, snapshot, { type: 'finish' })),
    ).toThrowError(
      expect.objectContaining({ code: 'INTERVIEW_REVISION_CONFLICT' }),
    );
    expect(() =>
      transitionInterview(startRequest(analysis), {
        questionActivationLimit: 0,
      }),
    ).toThrow(RangeError);
    expect(() =>
      transitionInterview(startRequest(analysis), {
        questionActivationLimit: 51,
      }),
    ).toThrow(RangeError);
  });

  it('tracks regenerated question IDs only in the current activation', () => {
    const oldQuestion = question(
      'question-shared',
      'requirement-1',
      'high',
      'Which booking flow should be used?',
    );
    const analysis = createAnalysis({
      requirements: [
        missingRequirement('requirement-1'),
        missingRequirement('requirement-2'),
      ],
      clarificationQuestions: [oldQuestion],
    });
    const started = transitionInterview(startRequest(analysis));
    const action = answerActionFor(analysis, started.snapshot);
    const regeneratedQuestion = question(
      'question-shared',
      'requirement-2',
      'high',
      'Who will manage booking requests?',
    );
    const updatedAnalysis = createAnalysis({
      requirements: [
        confirmedRequirement(
          'requirement-1',
          action.response.answer,
          'client-answer-1',
        ),
        missingRequirement('requirement-2'),
      ],
      clarificationQuestions: [regeneratedQuestion],
    });

    const result = transitionInterview(
      requestFor(analysis, started.snapshot, action),
      {
        clarificationResult: clarificationResultFor(
          updatedAnalysis,
          started.snapshot,
          action,
        ),
      },
    );

    expect(result.snapshot).toMatchObject({
      revision: 2,
      activeRequirementId: 'requirement-2',
      activeQuestionId: 'question-shared',
      askedDecisions: [
        { requirementId: 'requirement-1', askedAtRevision: 1 },
        { requirementId: 'requirement-2', askedAtRevision: 2 },
      ],
    });
  });

  it('ignores repeated question wording but allows a distinct follow-up for the same requirement', () => {
    const initialQuestion = question(
      'question-original',
      'requirement-1',
      'high',
      'What content will the homepage include?',
    );
    const analysis = createAnalysis({
      requirements: [missingRequirement('requirement-1')],
      clarificationQuestions: [initialQuestion],
    });
    const started = transitionInterview(startRequest(analysis));
    const action = answerActionFor(
      analysis,
      started.snapshot,
      'The content is not decided yet.',
    );
    const repeatedQuestion = question(
      'question-regenerated',
      'requirement-1',
      'high',
      'WHAT content will the homepage include?!',
    );
    const followUpQuestion = question(
      'question-follow-up',
      'requirement-1',
      'medium',
      'Who will provide the homepage content?',
    );
    const updatedAnalysis = createAnalysis({
      requirements: [missingRequirement('requirement-1')],
      clarificationQuestions: [repeatedQuestion, followUpQuestion],
    });

    const result = transitionInterview(
      requestFor(analysis, started.snapshot, action),
      {
        clarificationResult: clarificationResultFor(
          updatedAnalysis,
          started.snapshot,
          action,
        ),
      },
    );

    expect(result.snapshot).toMatchObject({
      phase: 'asking',
      revision: 2,
      activeRequirementId: 'requirement-1',
      activeQuestionId: 'question-follow-up',
      askedDecisions: [
        { requirementId: 'requirement-1', askedAtRevision: 1 },
        { requirementId: 'requirement-1', askedAtRevision: 2 },
      ],
    });
  });

  it('selects newly discovered decisions without changing confirmed evidence', () => {
    const existingConfirmed = confirmedOriginalRequirement(
      'requirement-confirmed',
    );
    const activeRequirement = missingRequirement('requirement-active');
    const activeQuestion = question(
      'question-active',
      activeRequirement.id,
      'high',
      'How should customers make a booking?',
    );
    const analysis = createAnalysis({
      requirements: [existingConfirmed, activeRequirement],
      clarificationQuestions: [activeQuestion],
    });
    const originalAnalysis = structuredClone(analysis);
    const started = transitionInterview(startRequest(analysis));
    const action = answerActionFor(analysis, started.snapshot);
    const newRequirement = missingRequirement('requirement-new');
    const updatedAnalysis = createAnalysis({
      requirements: [
        existingConfirmed,
        confirmedRequirement(
          activeRequirement.id,
          action.response.answer,
          'client-answer-1',
        ),
        newRequirement,
      ],
      clarificationQuestions: [
        question(
          'question-new',
          newRequirement.id,
          'medium',
          'Who will manage confirmed bookings?',
        ),
      ],
    });

    const result = transitionInterview(
      requestFor(analysis, started.snapshot, action),
      {
        clarificationResult: clarificationResultFor(
          updatedAnalysis,
          started.snapshot,
          action,
        ),
      },
    );

    expect(result.snapshot).toMatchObject({
      activeRequirementId: 'requirement-new',
      activeQuestionId: 'question-new',
    });
    expect(result.analysis.requirements[0]).toEqual(existingConfirmed);
    expect(analysis).toEqual(originalAnalysis);
  });

  it('keeps same-category decisions separate and caps repeated activations per requirement', () => {
    const firstRequirement = missingRequirement('requirement-1');
    const secondRequirement = missingRequirement('requirement-2');
    const askedDecisions = [1, 2, 3].map((askedAtRevision) => ({
      requirementId: firstRequirement.id,
      askedAtRevision,
    }));
    const snapshot: InterviewSnapshot = {
      phase: 'reviewing',
      revision: 3,
      activeRequirementId: null,
      activeQuestionId: null,
      askedDecisions,
      skippedDecisions: [],
      answerHistory: [],
    };
    const firstQuestion = question(
      'question-first',
      firstRequirement.id,
      'high',
      'What other booking detail is needed?',
    );
    const secondQuestion = question(
      'question-second',
      secondRequirement.id,
      'low',
      'Who confirms each booking?',
    );
    const analysis = createAnalysis({
      requirements: [firstRequirement, secondRequirement],
      clarificationQuestions: [firstQuestion, secondQuestion],
    });

    const result = transitionInterview(
      requestFor(analysis, snapshot, { type: 'resume' }),
    );

    expect(result.snapshot).toMatchObject({
      phase: 'asking',
      revision: 4,
      activeRequirementId: secondRequirement.id,
      activeQuestionId: secondQuestion.id,
    });

    const exhaustedAnalysis = createAnalysis({
      requirements: [firstRequirement],
      clarificationQuestions: [firstQuestion],
    });
    const exhaustedRequest = requestFor(exhaustedAnalysis, snapshot, {
      type: 'resume',
    });
    const originalRequest = structuredClone(exhaustedRequest);

    expect(transitionInterview(exhaustedRequest)).toMatchObject({
      snapshot: {
        phase: 'reviewing',
        revision: 4,
        activeRequirementId: null,
        activeQuestionId: null,
      },
    });
    expect(exhaustedRequest).toEqual(originalRequest);
  });

  it('reports revision mismatches without implying replay protection', () => {
    const input = startRequest();
    const started = transitionInterview(input);
    const mismatch = requestFor(input.previousAnalysis, started.snapshot, {
      type: 'finish',
    });
    mismatch.expectedRevision = 0;

    expect(() => transitionInterview(mismatch)).toThrowError(
      expect.objectContaining({ code: 'INTERVIEW_REVISION_CONFLICT' }),
    );
  });
});
