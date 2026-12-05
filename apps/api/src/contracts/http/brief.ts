import { z } from 'zod';

import {
  identifierSchema,
  nonWhitespaceStringSchema,
  TO_BE_CONFIRMED,
} from './common.js';

const confirmedBriefFieldSchema = z
  .object({
    status: z.literal('confirmed'),
    value: nonWhitespaceStringSchema.refine(
      (value) => value !== TO_BE_CONFIRMED,
      { message: 'Confirmed fields must contain a resolved value' },
    ),
  })
  .strict();

const unclearBriefFieldSchema = z
  .object({
    status: z.literal('unclear'),
    value: z.literal(TO_BE_CONFIRMED),
  })
  .strict();

const missingBriefFieldSchema = z
  .object({
    status: z.literal('missing'),
    value: z.literal(TO_BE_CONFIRMED),
  })
  .strict();

export const briefFieldSchema = z.discriminatedUnion('status', [
  confirmedBriefFieldSchema,
  unclearBriefFieldSchema,
  missingBriefFieldSchema,
]);

export const projectBriefSchema = z
  .object({
    projectName: briefFieldSchema,
    summary: briefFieldSchema,
    objectives: briefFieldSchema,
    targetAudience: briefFieldSchema,
    scope: briefFieldSchema,
    constraints: briefFieldSchema,
    timeline: briefFieldSchema,
    budget: briefFieldSchema,
    successCriteria: briefFieldSchema,
  })
  .strict();

export const deliverableSchema = z
  .object({
    id: identifierSchema,
    name: nonWhitespaceStringSchema,
    description: nonWhitespaceStringSchema,
    requirementIds: z.array(identifierSchema).min(1),
  })
  .strict();

export const clarificationPrioritySchema = z.enum(['high', 'medium', 'low']);

export const clarificationQuestionSchema = z
  .object({
    id: identifierSchema,
    question: nonWhitespaceStringSchema,
    priority: clarificationPrioritySchema,
    requirementIds: z.array(identifierSchema).min(1),
  })
  .strict();

export type BriefField = z.infer<typeof briefFieldSchema>;
export type ProjectBrief = z.infer<typeof projectBriefSchema>;
export type Deliverable = z.infer<typeof deliverableSchema>;
export type ClarificationPriority = z.infer<typeof clarificationPrioritySchema>;
export type ClarificationQuestion = z.infer<typeof clarificationQuestionSchema>;
