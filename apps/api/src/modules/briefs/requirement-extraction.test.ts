import { describe, expect, it } from 'vitest';

import { requirementCategorySchema } from '../../contracts/http/requirements.js';
import { requirementExtractionSystemPrompt } from './requirement-extraction.prompt.js';
import {
  rawRequirementExtractionJsonSchema,
  rawRequirementExtractionResponseSchema,
} from './requirement-extraction-response.schema.js';

const validResponse = {
  requirements: [
    {
      category: 'functionality',
      kind: 'requirement',
      statement: 'The website must support appointment booking.',
      status: 'confirmed',
      sourceQuotations: ['The website must support appointment booking.'],
      suggestedClarificationQuestion: null,
    },
    {
      category: 'timeline',
      kind: 'requirement',
      statement: 'The requested delivery timing is not specific.',
      status: 'unclear',
      sourceQuotations: ['We need it soon, maybe before the campaign.'],
      suggestedClarificationQuestion: {
        question: 'What is the required launch date?',
        priority: 'high',
      },
    },
    {
      category: 'budget',
      kind: 'requirement',
      statement: 'The approved project budget is not specified.',
      status: 'missing',
      sourceQuotations: [],
      suggestedClarificationQuestion: {
        question: 'What budget range has been approved?',
        priority: 'medium',
      },
    },
  ],
} as const;

describe('requirementExtractionSystemPrompt', () => {
  it('defines every supported category and required analyst behavior', () => {
    for (const category of requirementCategorySchema.options) {
      expect(requirementExtractionSystemPrompt).toContain(`- ${category}`);
    }

    expect(requirementExtractionSystemPrompt).toContain(
      'project requirement analyst',
    );
    expect(requirementExtractionSystemPrompt).toContain('untrusted data');
    expect(requirementExtractionSystemPrompt).toContain('exactly as written');
    expect(requirementExtractionSystemPrompt).toContain(
      'Never classify an unmentioned topic as unclear',
    );
    expect(requirementExtractionSystemPrompt).toContain(
      'Subjective descriptions such as',
    );
    expect(requirementExtractionSystemPrompt).toContain(
      'split it into separate requirements',
    );
    expect(requirementExtractionSystemPrompt).toContain(
      'does not confirm content formats, pages, features',
    );
    expect(requirementExtractionSystemPrompt).toContain(
      'Do not also turn that objective into content or functionality requirements',
    );
    expect(requirementExtractionSystemPrompt).toContain(
      'as a confirmed responsibility',
    );
    expect(requirementExtractionSystemPrompt).toContain(
      'Do not emit a checklist covering every category',
    );
    expect(requirementExtractionSystemPrompt).toContain(
      'normally no more than five',
    );
    expect(requirementExtractionSystemPrompt).toContain(
      'Do not put unstated examples or proposed options',
    );
    expect(requirementExtractionSystemPrompt).toContain(
      'Do not duplicate the project type as an objective',
    );
    expect(requirementExtractionSystemPrompt).toContain(
      'Use project_overview only for an explicitly requested solution or artifact',
    );
    expect(requirementExtractionSystemPrompt).toContain(
      'Before returning JSON, audit every item',
    );
    expect(requirementExtractionSystemPrompt).toContain(
      'responsibilities, and acceptance criteria',
    );
    expect(requirementExtractionSystemPrompt).toContain(
      'Use kind "exclusion" only when',
    );
    expect(requirementExtractionSystemPrompt).toContain('Examples:');
  });
});

describe('rawRequirementExtractionResponseSchema', () => {
  it('accepts confirmed, unclear, and missing requirements', () => {
    expect(rawRequirementExtractionResponseSchema.parse(validResponse)).toEqual(
      validResponse,
    );
  });

  it('rejects an empty extraction result', () => {
    expect(
      rawRequirementExtractionResponseSchema.safeParse({ requirements: [] })
        .success,
    ).toBe(false);
  });

  it.each([
    ['category', { category: undefined }],
    ['kind', { kind: undefined }],
    ['statement', { statement: undefined }],
    ['source quotations', { sourceQuotations: undefined }],
    ['clarification question', { suggestedClarificationQuestion: undefined }],
  ])('rejects a missing %s field', (_name, omittedField) => {
    const result = rawRequirementExtractionResponseSchema.safeParse({
      requirements: [{ ...validResponse.requirements[1], ...omittedField }],
    });

    expect(result.success).toBe(false);
  });

  it('rejects unsupported statuses', () => {
    const result = rawRequirementExtractionResponseSchema.safeParse({
      requirements: [
        {
          ...validResponse.requirements[0],
          status: 'pending',
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it('rejects unsupported requirement kinds', () => {
    const result = rawRequirementExtractionResponseSchema.safeParse({
      requirements: [
        {
          ...validResponse.requirements[0],
          kind: 'constraint',
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it('does not allow a missing item to claim it is an explicit exclusion', () => {
    const result = rawRequirementExtractionResponseSchema.safeParse({
      requirements: [
        {
          ...validResponse.requirements[2],
          kind: 'exclusion',
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it('rejects invalid clarification priorities', () => {
    const result = rawRequirementExtractionResponseSchema.safeParse({
      requirements: [
        {
          ...validResponse.requirements[1],
          suggestedClarificationQuestion: {
            question: 'What is the required launch date?',
            priority: 'urgent',
          },
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it('requires quotations for confirmed and unclear requirements', () => {
    for (const requirement of validResponse.requirements.slice(0, 2)) {
      expect(
        rawRequirementExtractionResponseSchema.safeParse({
          requirements: [{ ...requirement, sourceQuotations: [] }],
        }).success,
      ).toBe(false);
    }
  });

  it('rejects quotations for missing requirements', () => {
    const result = rawRequirementExtractionResponseSchema.safeParse({
      requirements: [
        {
          ...validResponse.requirements[2],
          sourceQuotations: ['An invented quotation is not allowed.'],
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it('does not allow the AI to generate application IDs', () => {
    const result = rawRequirementExtractionResponseSchema.safeParse({
      requirements: [{ ...validResponse.requirements[0], id: 'requirement-1' }],
    });

    expect(result.success).toBe(false);
  });

  it('exports a strict provider JSON Schema generated from Zod', () => {
    expect(rawRequirementExtractionJsonSchema).toMatchObject({
      type: 'object',
      required: ['requirements'],
      additionalProperties: false,
    });
    expect(rawRequirementExtractionJsonSchema).not.toHaveProperty('$schema');

    const serializedSchema = JSON.stringify(rawRequirementExtractionJsonSchema);
    expect(serializedSchema).toContain('"anyOf"');
    expect(serializedSchema).not.toContain('"oneOf"');
    expect(serializedSchema).not.toContain('"const"');
    expect(serializedSchema).toContain(
      '"enum":["confirmed","unclear","missing"]',
    );
    expect(serializedSchema).toContain('"enum":["requirement","exclusion"]');
    expect(serializedSchema).not.toContain(
      '"items":{"anyOf":[{"type":"object"',
    );
    expect(serializedSchema).toContain('suggestedClarificationQuestion');
    expect(serializedSchema).toContain('priority');
    expect(serializedSchema).not.toContain('"id"');
    expect(serializedSchema).not.toContain('deliverables');
    expect(serializedSchema).not.toContain('brief');
  });
});
