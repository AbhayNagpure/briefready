import { z } from 'zod';

import { nonWhitespaceStringSchema } from '../../contracts/http/common.js';
import {
  clarificationAnswerOptionSchema,
  clarificationPrioritySchema,
} from '../../contracts/http/brief.js';
import {
  requirementCategorySchema,
  requirementStatusSchema,
} from '../../contracts/http/requirements.js';

const sourceQuotationSchema = nonWhitespaceStringSchema.describe(
  'An exact, verbatim quotation from the original client request.',
);

export const suggestedClarificationQuestionSchema = z
  .object({
    question: nonWhitespaceStringSchema.describe(
      'One concise question that resolves the requirement.',
    ),
    whyItMatters: nonWhitespaceStringSchema.describe(
      'One short sentence explaining why the answer matters.',
    ),
    suggestedAnswers: z
      .array(clarificationAnswerOptionSchema)
      .length(3)
      .describe(
        'Exactly three project-relevant answer choices. These are suggestions, not facts.',
      ),
    priority: clarificationPrioritySchema.describe(
      'Impact on scope, cost, deadline, responsibilities, or completion.',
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
export const rawRequirementBasisSchema = z.enum([
  'explicit_requirement',
  'business_goal',
  'implementation_suggestion',
  'ambiguous_preference',
  'unresolved_decision',
  'missing_decision',
  'explicit_exclusion',
]);

const confirmedStatusSchema = z.enum([requirementStatusSchema.enum.confirmed]);
const unclearStatusSchema = z.enum([requirementStatusSchema.enum.unclear]);
const missingStatusSchema = z.enum([requirementStatusSchema.enum.missing]);

const rawConfirmedPositiveRequirementSchema = z
  .object({
    ...rawRequirementShape,
    kind: z.literal(rawRequirementKindSchema.enum.requirement),
    basis: z.enum([
      rawRequirementBasisSchema.enum.explicit_requirement,
      rawRequirementBasisSchema.enum.business_goal,
    ]),
    status: confirmedStatusSchema,
    sourceQuotations: z.array(sourceQuotationSchema).min(1),
    suggestedClarificationQuestion: z.null(),
  })
  .strict();

const rawConfirmedExclusionSchema = z
  .object({
    ...rawRequirementShape,
    kind: z.literal(rawRequirementKindSchema.enum.exclusion),
    basis: z.literal(rawRequirementBasisSchema.enum.explicit_exclusion),
    status: confirmedStatusSchema,
    sourceQuotations: z.array(sourceQuotationSchema).min(1),
    suggestedClarificationQuestion: z.null(),
  })
  .strict();

const rawUnclearRequirementSchema = z
  .object({
    ...rawRequirementShape,
    kind: rawRequirementKindSchema,
    basis: z.enum([
      rawRequirementBasisSchema.enum.implementation_suggestion,
      rawRequirementBasisSchema.enum.ambiguous_preference,
      rawRequirementBasisSchema.enum.unresolved_decision,
    ]),
    status: unclearStatusSchema,
    sourceQuotations: z.array(sourceQuotationSchema).min(1),
    suggestedClarificationQuestion: suggestedClarificationQuestionSchema,
  })
  .strict();

const rawMissingRequirementSchema = z
  .object({
    ...rawRequirementShape,
    kind: z.literal(rawRequirementKindSchema.enum.requirement),
    basis: z.literal(rawRequirementBasisSchema.enum.missing_decision),
    status: missingStatusSchema,
    sourceQuotations: z.array(sourceQuotationSchema).length(0),
    suggestedClarificationQuestion: suggestedClarificationQuestionSchema,
  })
  .strict();

export const rawExtractedRequirementSchema = z.union([
  rawConfirmedPositiveRequirementSchema,
  rawConfirmedExclusionSchema,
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
    basis: rawRequirementBasisSchema,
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

const removeSchemaDescriptions = (value: unknown): void => {
  if (typeof value !== 'object' || value === null) {
    return;
  }

  if (Array.isArray(value)) {
    value.forEach(removeSchemaDescriptions);
    return;
  }

  const schemaNode = value as Record<string, unknown>;
  delete schemaNode.description;
  Object.values(schemaNode).forEach(removeSchemaDescriptions);
};

// Language rules belong in the system prompt. English schema descriptions can
// otherwise pull generated client-facing text back to English in Hinglish mode.
removeSchemaDescriptions(generatedJsonSchema);

export const rawRequirementExtractionJsonSchema = generatedJsonSchema;

export type RawExtractedRequirement = z.infer<
  typeof rawExtractedRequirementSchema
>;
export type RawRequirementExtractionResponse = z.infer<
  typeof rawRequirementExtractionResponseSchema
>;
export type SuggestedClarificationQuestion = z.infer<
  typeof suggestedClarificationQuestionSchema
>;
