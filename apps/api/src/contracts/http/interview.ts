import { z } from 'zod';

import { analyzeResponseSchema } from './analyze.js';
import {
  answeredClarificationSchema,
  clientAnswerHistorySchema,
  MAX_CLARIFICATION_HISTORY,
  skippedClarificationSchema,
} from './clarify.js';
import { identifierSchema, nonWhitespaceStringSchema } from './common.js';

export const DEFAULT_INTERVIEW_QUESTION_TURN_LIMIT = 15;
export const MAX_INTERVIEW_QUESTION_ACTIVATIONS = MAX_CLARIFICATION_HISTORY;

const safeRevisionSchema = z
  .number()
  .int()
  .nonnegative()
  .refine(Number.isSafeInteger, { message: 'Revision must be a safe integer' });

const positiveRevisionSchema = safeRevisionSchema.refine(
  (revision) => revision > 0,
  { message: 'Initialized interview revisions must be positive' },
);

export const interviewPhaseSchema = z.enum(['asking', 'reviewing', 'complete']);

export const interviewDecisionReferenceSchema = z
  .object({
    requirementId: identifierSchema,
    askedAtRevision: positiveRevisionSchema,
  })
  .strict();

export const interviewSkippedDecisionReferenceSchema =
  interviewDecisionReferenceSchema
    .extend({ questionKey: nonWhitespaceStringSchema })
    .strict();

const addDuplicateActivationRevisionIssues = (
  references: readonly z.infer<typeof interviewDecisionReferenceSchema>[],
  path: 'askedDecisions' | 'skippedDecisions',
  context: z.RefinementCtx,
): void => {
  const activationRevisions = new Set<number>();

  references.forEach((reference, index) => {
    if (activationRevisions.has(reference.askedAtRevision)) {
      context.addIssue({
        code: 'custom',
        message: 'Question activation revisions must be unique',
        path: [path, index, 'askedAtRevision'],
      });
    }
    activationRevisions.add(reference.askedAtRevision);
  });
};

export const interviewSnapshotSchema = z
  .object({
    phase: interviewPhaseSchema,
    revision: positiveRevisionSchema,
    activeRequirementId: z.union([identifierSchema, z.null()]),
    activeQuestionId: z.union([identifierSchema, z.null()]),
    askedDecisions: z
      .array(interviewDecisionReferenceSchema)
      .max(MAX_INTERVIEW_QUESTION_ACTIVATIONS),
    skippedDecisions: z
      .array(interviewSkippedDecisionReferenceSchema)
      .max(MAX_INTERVIEW_QUESTION_ACTIVATIONS),
    answerHistory: clientAnswerHistorySchema,
  })
  .strict()
  .superRefine((snapshot, context) => {
    const isAsking = snapshot.phase === 'asking';
    const hasActiveRequirement = snapshot.activeRequirementId !== null;
    const hasActiveQuestion = snapshot.activeQuestionId !== null;

    if (
      (isAsking && (!hasActiveRequirement || !hasActiveQuestion)) ||
      (!isAsking && (hasActiveRequirement || hasActiveQuestion))
    ) {
      context.addIssue({
        code: 'custom',
        message:
          'Only an asking interview may have an active requirement and question',
        path: ['phase'],
      });
    }

    addDuplicateActivationRevisionIssues(
      snapshot.askedDecisions,
      'askedDecisions',
      context,
    );
    addDuplicateActivationRevisionIssues(
      snapshot.skippedDecisions,
      'skippedDecisions',
      context,
    );

    const askedRequirementsByRevision = new Map(
      snapshot.askedDecisions.map((reference) => [
        reference.askedAtRevision,
        reference.requirementId,
      ]),
    );
    snapshot.skippedDecisions.forEach((reference, index) => {
      if (
        askedRequirementsByRevision.get(reference.askedAtRevision) !==
        reference.requirementId
      ) {
        context.addIssue({
          code: 'custom',
          message: 'A skipped decision must reference an asked activation',
          path: ['skippedDecisions', index],
        });
      }
    });

    for (const [path, references] of [
      ['askedDecisions', snapshot.askedDecisions],
      ['skippedDecisions', snapshot.skippedDecisions],
    ] as const) {
      references.forEach((reference, index) => {
        if (reference.askedAtRevision > snapshot.revision) {
          context.addIssue({
            code: 'custom',
            message: 'A decision cannot be recorded after the current revision',
            path: [path, index, 'askedAtRevision'],
          });
        }
      });
    }

    if (isAsking) {
      const activeQuestionWasCounted = snapshot.askedDecisions.some(
        (reference) =>
          reference.requirementId === snapshot.activeRequirementId &&
          reference.askedAtRevision === snapshot.revision,
      );

      if (!activeQuestionWasCounted) {
        context.addIssue({
          code: 'custom',
          message:
            'The active question must be counted at the current revision',
          path: ['askedDecisions'],
        });
      }
    }
  });

const answerInterviewActionSchema = z
  .object({
    type: z.literal('answer'),
    requirementId: identifierSchema,
    response: answeredClarificationSchema,
  })
  .strict();

const skipInterviewActionSchema = z
  .object({
    type: z.literal('skip'),
    requirementId: identifierSchema,
    response: skippedClarificationSchema,
  })
  .strict();

const startInterviewActionSchema = z
  .object({
    type: z.literal('start'),
    answerHistory: clientAnswerHistorySchema,
  })
  .strict();
const finishInterviewActionSchema = z
  .object({ type: z.literal('finish') })
  .strict();
const resumeInterviewActionSchema = z
  .object({ type: z.literal('resume') })
  .strict();
const acceptInterviewActionSchema = z
  .object({ type: z.literal('accept') })
  .strict();

export const interviewActionSchema = z.discriminatedUnion('type', [
  startInterviewActionSchema,
  answerInterviewActionSchema,
  skipInterviewActionSchema,
  finishInterviewActionSchema,
  resumeInterviewActionSchema,
  acceptInterviewActionSchema,
]);

export type InterviewAction = z.infer<typeof interviewActionSchema>;

const allowedActionsByPhase = {
  asking: new Set<InterviewAction['type']>(['answer', 'skip', 'finish']),
  reviewing: new Set<InterviewAction['type']>(['resume', 'accept']),
  complete: new Set<InterviewAction['type']>(),
} satisfies Record<
  z.infer<typeof interviewPhaseSchema>,
  ReadonlySet<InterviewAction['type']>
>;

type Analysis = z.infer<typeof analyzeResponseSchema>;
type Snapshot = z.infer<typeof interviewSnapshotSchema>;

const addMissingClientAnswerHistoryIssues = (
  analysis: Analysis,
  answerHistory: z.infer<typeof clientAnswerHistorySchema>,
  analysisPath: 'analysis' | 'previousAnalysis',
  context: z.RefinementCtx,
): void => {
  const answerIds = new Set(answerHistory.map(({ id }) => id));

  analysis.requirements.forEach((requirement, requirementIndex) => {
    if (requirement.status === 'missing') {
      return;
    }

    requirement.evidence.forEach((evidence, evidenceIndex) => {
      if (
        evidence.source === 'client_answer' &&
        !answerIds.has(evidence.clientAnswerId)
      ) {
        context.addIssue({
          code: 'custom',
          message: 'Client answer evidence must reference answer history',
          path: [
            analysisPath,
            'requirements',
            requirementIndex,
            'evidence',
            evidenceIndex,
            'clientAnswerId',
          ],
        });
      }
    });
  });
};

const addUnknownRequirementIssues = (
  analysis: Analysis,
  snapshot: Snapshot,
  context: z.RefinementCtx,
): void => {
  const requirementIds = new Set(
    analysis.requirements.map((requirement) => requirement.id),
  );

  for (const [path, references] of [
    ['askedDecisions', snapshot.askedDecisions],
    ['skippedDecisions', snapshot.skippedDecisions],
  ] as const) {
    references.forEach((reference, index) => {
      if (!requirementIds.has(reference.requirementId)) {
        context.addIssue({
          code: 'custom',
          message: 'Decision must reference an existing requirement',
          path: ['snapshot', path, index, 'requirementId'],
        });
      }
    });
  }
};

const activeQuestionFor = (analysis: Analysis, questionId: string) =>
  analysis.clarificationQuestions.find(
    (question) => question.id === questionId,
  );

const addActiveReferenceIssues = (
  analysis: Analysis,
  snapshot: Snapshot,
  context: z.RefinementCtx,
): void => {
  if (
    snapshot.activeRequirementId === null ||
    snapshot.activeQuestionId === null
  ) {
    return;
  }

  const requirement = analysis.requirements.find(
    ({ id }) => id === snapshot.activeRequirementId,
  );
  if (requirement === undefined || requirement.status === 'confirmed') {
    context.addIssue({
      code: 'custom',
      message: 'The active requirement must be unresolved',
      path: ['snapshot', 'activeRequirementId'],
    });
  }

  const question = activeQuestionFor(analysis, snapshot.activeQuestionId);
  if (
    question === undefined ||
    !question.requirementIds.includes(snapshot.activeRequirementId)
  ) {
    context.addIssue({
      code: 'custom',
      message: 'The active question must target the active requirement',
      path: ['snapshot', 'activeQuestionId'],
    });
  }
};

export const interviewNextRequestSchema = z
  .object({
    previousAnalysis: analyzeResponseSchema,
    snapshot: z.union([interviewSnapshotSchema, z.null()]),
    expectedRevision: safeRevisionSchema,
    action: interviewActionSchema,
  })
  .strict()
  .superRefine((request, context) => {
    const currentRevision = request.snapshot?.revision ?? 0;
    if (request.expectedRevision !== currentRevision) {
      context.addIssue({
        code: 'custom',
        message: 'Expected revision must match the interview snapshot',
        path: ['expectedRevision'],
      });
    }

    if (request.snapshot !== null) {
      addUnknownRequirementIssues(
        request.previousAnalysis,
        request.snapshot,
        context,
      );
      addActiveReferenceIssues(
        request.previousAnalysis,
        request.snapshot,
        context,
      );
      addMissingClientAnswerHistoryIssues(
        request.previousAnalysis,
        request.snapshot.answerHistory,
        'previousAnalysis',
        context,
      );

      if (
        !allowedActionsByPhase[request.snapshot.phase].has(request.action.type)
      ) {
        context.addIssue({
          code: 'custom',
          message: 'The action is not allowed in the current interview phase',
          path: ['action', 'type'],
        });
      }

      if (
        request.action.type === 'resume' &&
        request.previousAnalysis.clarificationQuestions.length === 0
      ) {
        context.addIssue({
          code: 'custom',
          message: 'The interview has no unresolved question to resume',
          path: ['action', 'type'],
        });
      }
    } else {
      if (request.action.type !== 'start') {
        context.addIssue({
          code: 'custom',
          message: 'A new interview must be initialized with the start action',
          path: ['action', 'type'],
        });
      } else {
        addMissingClientAnswerHistoryIssues(
          request.previousAnalysis,
          request.action.answerHistory,
          'previousAnalysis',
          context,
        );
      }
    }

    if (request.action.type !== 'answer' && request.action.type !== 'skip') {
      return;
    }

    const action = request.action;
    const requirement = request.previousAnalysis.requirements.find(
      ({ id }) => id === action.requirementId,
    );
    if (requirement === undefined || requirement.status === 'confirmed') {
      context.addIssue({
        code: 'custom',
        message: 'The action must target an unresolved requirement',
        path: ['action', 'requirementId'],
      });
    }

    const question = activeQuestionFor(
      request.previousAnalysis,
      action.response.questionId,
    );
    if (
      question === undefined ||
      question.question !== action.response.question ||
      !question.requirementIds.includes(action.requirementId)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'The response must match a question for the requirement',
        path: ['action', 'response'],
      });
    }

    if (
      request.snapshot !== null &&
      (action.requirementId !== request.snapshot.activeRequirementId ||
        action.response.questionId !== request.snapshot.activeQuestionId)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'The action must target the active interview question',
        path: ['action'],
      });
    }
  });

export const interviewNextResponseSchema = z
  .object({
    analysis: analyzeResponseSchema,
    snapshot: interviewSnapshotSchema,
  })
  .strict()
  .superRefine((response, context) => {
    addUnknownRequirementIssues(response.analysis, response.snapshot, context);
    addActiveReferenceIssues(response.analysis, response.snapshot, context);
    addMissingClientAnswerHistoryIssues(
      response.analysis,
      response.snapshot.answerHistory,
      'analysis',
      context,
    );
  });

export type InterviewPhase = z.infer<typeof interviewPhaseSchema>;
export type InterviewDecisionReference = z.infer<
  typeof interviewDecisionReferenceSchema
>;
export type InterviewSkippedDecisionReference = z.infer<
  typeof interviewSkippedDecisionReferenceSchema
>;
export type InterviewSnapshot = z.infer<typeof interviewSnapshotSchema>;
export type InterviewNextRequest = z.infer<typeof interviewNextRequestSchema>;
export type InterviewNextResponse = z.infer<typeof interviewNextResponseSchema>;
