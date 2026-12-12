import { z } from 'zod';

import {
  identifierSchema,
  nonPlaceholderStringSchema,
  nonWhitespaceStringSchema,
  TO_BE_CONFIRMED,
} from './common.js';

const confirmedBriefFieldSchema = z
  .object({
    status: z.literal('confirmed'),
    value: nonPlaceholderStringSchema,
  })
  .strict();

const unclearBriefFieldSchema = z
  .object({
    status: z.literal('unclear'),
    value: nonWhitespaceStringSchema.refine(
      (value) => value.includes(TO_BE_CONFIRMED),
      {
        message: `Unclear brief fields must identify pending information as "${TO_BE_CONFIRMED}"`,
      },
    ),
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
    exclusions: briefFieldSchema,
    functionality: briefFieldSchema,
    design: briefFieldSchema,
    content: briefFieldSchema,
    responsibilities: briefFieldSchema,
    constraints: briefFieldSchema,
    timeline: briefFieldSchema,
    budget: briefFieldSchema,
    successCriteria: briefFieldSchema,
  })
  .strict();

const requirementIdsSchema = z
  .array(identifierSchema)
  .min(1)
  .superRefine((requirementIds, context) => {
    const uniqueRequirementIds = new Set<string>();

    requirementIds.forEach((requirementId, index) => {
      if (uniqueRequirementIds.has(requirementId)) {
        context.addIssue({
          code: 'custom',
          message: 'Requirement IDs must be unique',
          path: [index],
        });
      }

      uniqueRequirementIds.add(requirementId);
    });
  });

export const deliverableSchema = z
  .object({
    id: identifierSchema,
    name: nonWhitespaceStringSchema,
    description: nonWhitespaceStringSchema,
    requirementIds: requirementIdsSchema,
  })
  .strict();

export const clarificationPrioritySchema = z.enum(['high', 'medium', 'low']);

export const scopePrioritySchema = z.enum([
  'essential',
  'optional',
  'deferred',
]);

export const scopePriorityAssignmentSchema = z
  .object({
    requirementId: identifierSchema,
    priority: scopePrioritySchema,
  })
  .strict();

export const analysisFingerprintSchema = z.string().regex(/^[a-f0-9]{64}$/u);

export const scopeAnalysisFingerprintSchema = analysisFingerprintSchema;

export const approvedScopeOverlaySchema = z
  .object({
    proposalId: identifierSchema,
    proposalTitle: nonWhitespaceStringSchema,
    analysisFingerprint: scopeAnalysisFingerprintSchema,
    priorities: z.array(scopePriorityAssignmentSchema),
  })
  .strict()
  .superRefine((overlay, context) => {
    const requirementIds = new Set<string>();

    overlay.priorities.forEach(({ requirementId }, index) => {
      if (requirementIds.has(requirementId)) {
        context.addIssue({
          code: 'custom',
          message: 'Scope priority requirement IDs must be unique',
          path: ['priorities', index, 'requirementId'],
        });
      }
      requirementIds.add(requirementId);
    });
  });

export const acceptanceCriterionSchema = z
  .object({
    id: identifierSchema,
    deliverableId: identifierSchema,
    statement: nonWhitespaceStringSchema.max(600),
  })
  .strict();

export const approvedReadinessOverlaySchema = z
  .object({
    analysisFingerprint: analysisFingerprintSchema,
    criteria: z.array(acceptanceCriterionSchema).max(100),
  })
  .strict()
  .superRefine((overlay, context) => {
    const criterionIds = new Set<string>();

    overlay.criteria.forEach(({ id }, index) => {
      if (criterionIds.has(id)) {
        context.addIssue({
          code: 'custom',
          message: 'Acceptance criterion IDs must be unique',
          path: ['criteria', index, 'id'],
        });
      }
      criterionIds.add(id);
    });
  });

export const clarificationAnswerOptionSchema = z
  .object({
    label: nonWhitespaceStringSchema,
    tradeoff: z.union([nonWhitespaceStringSchema, z.null()]),
  })
  .strict();

export const clarificationQuestionSchema = z
  .object({
    id: identifierSchema,
    question: nonWhitespaceStringSchema,
    whyItMatters: nonWhitespaceStringSchema,
    suggestedAnswers: z.array(clarificationAnswerOptionSchema).max(4),
    priority: clarificationPrioritySchema,
    requirementIds: requirementIdsSchema,
  })
  .strict();

export type BriefField = z.infer<typeof briefFieldSchema>;
export type ProjectBrief = z.infer<typeof projectBriefSchema>;
export type Deliverable = z.infer<typeof deliverableSchema>;
export type ClarificationPriority = z.infer<typeof clarificationPrioritySchema>;
export type ScopePriority = z.infer<typeof scopePrioritySchema>;
export type ScopePriorityAssignment = z.infer<
  typeof scopePriorityAssignmentSchema
>;
export type ApprovedScopeOverlay = z.infer<typeof approvedScopeOverlaySchema>;
export type AcceptanceCriterion = z.infer<typeof acceptanceCriterionSchema>;
export type ApprovedReadinessOverlay = z.infer<
  typeof approvedReadinessOverlaySchema
>;
export type ClarificationAnswerOption = z.infer<
  typeof clarificationAnswerOptionSchema
>;
export type ClarificationQuestion = z.infer<typeof clarificationQuestionSchema>;
