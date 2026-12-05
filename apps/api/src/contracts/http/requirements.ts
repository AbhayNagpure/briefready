import { z } from 'zod';

import {
  identifierSchema,
  nonPlaceholderStringSchema,
  nonWhitespaceStringSchema,
  TO_BE_CONFIRMED,
} from './common.js';

export const requirementCategorySchema = z.enum([
  'project_overview',
  'objectives',
  'target_audience',
  'scope',
  'functionality',
  'content',
  'design',
  'technical',
  'responsibilities',
  'timeline',
  'budget',
  'constraints',
  'success_criteria',
]);

export const requirementStatusSchema = z.enum([
  'confirmed',
  'unclear',
  'missing',
]);

const originalRequestEvidenceSchema = z
  .object({
    source: z.literal('original_request'),
    excerpt: nonWhitespaceStringSchema,
    startIndex: z.number().int().nonnegative(),
    endIndex: z.number().int().positive(),
  })
  .strict()
  .refine((evidence) => evidence.endIndex > evidence.startIndex, {
    message: 'endIndex must be greater than startIndex',
    path: ['endIndex'],
  });

const clientAnswerEvidenceSchema = z
  .object({
    source: z.literal('client_answer'),
    clientAnswerId: identifierSchema,
    excerpt: nonWhitespaceStringSchema,
  })
  .strict();

export const evidenceSchema = z.discriminatedUnion('source', [
  originalRequestEvidenceSchema,
  clientAnswerEvidenceSchema,
]);

const requirementShape = {
  id: identifierSchema,
  category: requirementCategorySchema,
  label: nonWhitespaceStringSchema,
};

const confirmedRequirementSchema = z
  .object({
    ...requirementShape,
    status: z.literal('confirmed'),
    value: nonPlaceholderStringSchema,
    evidence: z.array(evidenceSchema).min(1),
  })
  .strict();

const unclearRequirementSchema = z
  .object({
    ...requirementShape,
    status: z.literal('unclear'),
    value: nonPlaceholderStringSchema,
    evidence: z.array(evidenceSchema).min(1),
  })
  .strict();

const missingRequirementSchema = z
  .object({
    ...requirementShape,
    status: z.literal('missing'),
    value: z.literal(TO_BE_CONFIRMED),
  })
  .strict();

export const requirementSchema = z.discriminatedUnion('status', [
  confirmedRequirementSchema,
  unclearRequirementSchema,
  missingRequirementSchema,
]);

export type RequirementCategory = z.infer<typeof requirementCategorySchema>;
export type RequirementStatus = z.infer<typeof requirementStatusSchema>;
export type Evidence = z.infer<typeof evidenceSchema>;
export type Requirement = z.infer<typeof requirementSchema>;
