import { z } from 'zod';

import { nonWhitespaceStringSchema } from '../../contracts/http/common.js';
import { clarificationPrioritySchema } from '../../contracts/http/brief.js';
import {
  requirementCategorySchema,
  requirementStatusSchema,
} from '../../contracts/http/requirements.js';

const sourceQuotationSchema = nonWhitespaceStringSchema.describe(
  'An exact, verbatim quotation from the original client request.',
);

const suggestedClarificationQuestionSchema = z
  .object({
    question: nonWhitespaceStringSchema.describe(
      'One concise question that resolves the requirement.',
    ),
    priority: clarificationPrioritySchema.describe(
      'Impact on scope, cost, delivery, or acceptance criteria.',
    ),
  })
  .strict();

const rawRequirementShape = {
  category: requirementCategorySchema,
  statement: nonWhitespaceStringSchema.describe(
    'A concise statement grounded only in the client request.',
  ),
};

export const rawRequirementKindSchema = z.enum(['requirement', 'exclusion']);

const confirmedStatusSchema = z.enum([requirementStatusSchema.enum.confirmed]);
const unclearStatusSchema = z.enum([requirementStatusSchema.enum.unclear]);
const missingStatusSchema = z.enum([requirementStatusSchema.enum.missing]);

const rawConfirmedRequirementSchema = z
  .object({
    ...rawRequirementShape,
    kind: rawRequirementKindSchema,
    status: confirmedStatusSchema,
    sourceQuotations: z.array(sourceQuotationSchema).min(1),
    suggestedClarificationQuestion: z.null(),
  })
  .strict();

const rawUnclearRequirementSchema = z
  .object({
    ...rawRequirementShape,
    kind: rawRequirementKindSchema,
    status: unclearStatusSchema,
    sourceQuotations: z.array(sourceQuotationSchema).min(1),
    suggestedClarificationQuestion: suggestedClarificationQuestionSchema,
  })
  .strict();

const rawMissingRequirementSchema = z
  .object({
    ...rawRequirementShape,
    kind: z.literal(rawRequirementKindSchema.enum.requirement),
    status: missingStatusSchema,
    sourceQuotations: z.array(sourceQuotationSchema).length(0),
    suggestedClarificationQuestion: suggestedClarificationQuestionSchema,
  })
  .strict();

export const rawExtractedRequirementSchema = z.union([
  rawConfirmedRequirementSchema,
  rawUnclearRequirementSchema,
  rawMissingRequirementSchema,
]);

export const rawRequirementExtractionResponseSchema = z
  .object({
    requirements: z.array(rawExtractedRequirementSchema).min(1),
  })
  .strict();

// Groq cannot compile the runtime union because both category and status are
// enum-valued discriminator candidates. This provider shape keeps every field
// strict while the runtime schema above enforces the status-dependent rules.
const providerRawExtractedRequirementSchema = z
  .object({
    ...rawRequirementShape,
    kind: rawRequirementKindSchema,
    status: requirementStatusSchema,
    sourceQuotations: z.array(sourceQuotationSchema),
    suggestedClarificationQuestion: z.union([
      suggestedClarificationQuestionSchema,
      z.null(),
    ]),
  })
  .strict();

const providerRequirementExtractionResponseSchema = z
  .object({
    requirements: z.array(providerRawExtractedRequirementSchema).min(1),
  })
  .strict();

const generatedJsonSchema = z.toJSONSchema(
  providerRequirementExtractionResponseSchema,
  { target: 'draft-7' },
);

// The provider receives the schema body, not a JSON Schema dialect declaration.
delete generatedJsonSchema.$schema;

export const rawRequirementExtractionJsonSchema = generatedJsonSchema;

export type RawExtractedRequirement = z.infer<
  typeof rawExtractedRequirementSchema
>;
export type RawRequirementExtractionResponse = z.infer<
  typeof rawRequirementExtractionResponseSchema
>;
