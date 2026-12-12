import { z } from 'zod';

import { analyzeResponseSchema, clientRequestSchema } from './analyze.js';
import {
  contentLanguageSchema,
  identifierSchema,
  nonWhitespaceStringSchema,
} from './common.js';

export const MAX_CLIENT_ANSWER_LENGTH = 4_000;
export const MAX_CLARIFICATION_ANSWERS = 25;
export const MAX_CLARIFICATION_HISTORY = 50;

const clientAnswerTextSchema = z
  .string()
  .max(MAX_CLIENT_ANSWER_LENGTH)
  .refine((answer) => answer.trim().length > 0, {
    message: 'Answer must contain at least one non-whitespace character',
  });

const clarificationAnswerShape = {
  questionId: identifierSchema,
  question: nonWhitespaceStringSchema,
};

export const answeredClarificationSchema = z
  .object({
    ...clarificationAnswerShape,
    status: z.literal('answered'),
    answer: clientAnswerTextSchema,
  })
  .strict();

export const skippedClarificationSchema = z
  .object({
    ...clarificationAnswerShape,
    status: z.literal('skipped'),
  })
  .strict();

export const clarificationAnswerSchema = z.discriminatedUnion('status', [
  answeredClarificationSchema,
  skippedClarificationSchema,
]);

export const clientAnswerRecordSchema = answeredClarificationSchema
  .extend({ id: identifierSchema })
  .strict();

const addDuplicateAnswerIdIssues = (
  answers: readonly z.infer<typeof clientAnswerRecordSchema>[],
  context: z.RefinementCtx,
) => {
  const answerIds = new Set<string>();

  answers.forEach((answer, index) => {
    if (answerIds.has(answer.id)) {
      context.addIssue({
        code: 'custom',
        message: 'Client answer IDs must be unique',
        path: [index, 'id'],
      });
    }
    answerIds.add(answer.id);
  });
};

export const clientAnswerHistorySchema = z
  .array(clientAnswerRecordSchema)
  .max(MAX_CLARIFICATION_HISTORY)
  .superRefine(addDuplicateAnswerIdIssues);

const addDuplicateQuestionIssues = (
  answers: readonly z.infer<typeof clarificationAnswerSchema>[],
  context: z.RefinementCtx,
): void => {
  const questionIds = new Set<string>();

  answers.forEach((answer, index) => {
    if (questionIds.has(answer.questionId)) {
      context.addIssue({
        code: 'custom',
        message: 'Each clarification question may be answered only once',
        path: ['answers', index, 'questionId'],
      });
    }
    questionIds.add(answer.questionId);
  });
};

export const clarifyRequestSchema = z
  .object({
    language: contentLanguageSchema.default('english'),
    originalRequest: clientRequestSchema,
    previousAnalysis: analyzeResponseSchema,
    previousAnswers: clientAnswerHistorySchema,
    answers: z
      .array(clarificationAnswerSchema)
      .min(1)
      .max(MAX_CLARIFICATION_ANSWERS),
  })
  .strict()
  .superRefine((request, context) => {
    if (request.language !== request.previousAnalysis.language) {
      context.addIssue({
        code: 'custom',
        message: 'Language must match the previous analysis',
        path: ['language'],
      });
    }

    if (request.originalRequest !== request.previousAnalysis.originalRequest) {
      context.addIssue({
        code: 'custom',
        message: 'Original request must match the previous analysis',
        path: ['originalRequest'],
      });
    }

    addDuplicateQuestionIssues(request.answers, context);

    const unresolvedQuestionIds = new Set(
      request.previousAnalysis.clarificationQuestions.map(({ id }) => id),
    );
    const unresolvedQuestions = new Map(
      request.previousAnalysis.clarificationQuestions.map((question) => [
        question.id,
        question.question,
      ]),
    );

    request.answers.forEach((answer, index) => {
      if (!unresolvedQuestionIds.has(answer.questionId)) {
        context.addIssue({
          code: 'custom',
          message: 'Answer must reference an unresolved clarification question',
          path: ['answers', index, 'questionId'],
        });
      }

      if (unresolvedQuestions.get(answer.questionId) !== answer.question) {
        context.addIssue({
          code: 'custom',
          message:
            'Question text must match the referenced clarification question',
          path: ['answers', index, 'question'],
        });
      }
    });

    const answeredCount = request.answers.filter(
      ({ status }) => status === 'answered',
    ).length;
    if (
      request.previousAnswers.length + answeredCount >
      MAX_CLARIFICATION_HISTORY
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Client answer history exceeds the supported limit',
        path: ['answers'],
      });
    }
  });

export const clarifyResponseSchema = z
  .object({
    analysis: analyzeResponseSchema,
    answerHistory: clientAnswerHistorySchema,
  })
  .strict();

export type ClarificationAnswer = z.infer<typeof clarificationAnswerSchema>;
export type ClientAnswerRecord = z.infer<typeof clientAnswerRecordSchema>;
export type ClarifyRequest = z.infer<typeof clarifyRequestSchema>;
export type ClarifyResponse = z.infer<typeof clarifyResponseSchema>;
