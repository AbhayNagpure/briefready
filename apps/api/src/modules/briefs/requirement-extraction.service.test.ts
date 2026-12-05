import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestStructuredJsonCompletionMock = vi.hoisted(() => vi.fn());

vi.mock('../../integrations/groq.js', async (importOriginal) => {
  const integration =
    await importOriginal<typeof import('../../integrations/groq.js')>();

  return {
    ...integration,
    requestStructuredJsonCompletion: requestStructuredJsonCompletionMock,
  };
});

import { GroqIntegrationError } from '../../integrations/groq.js';
import { requirementExtractionSystemPrompt } from './requirement-extraction.prompt.js';
import { rawRequirementExtractionJsonSchema } from './requirement-extraction-response.schema.js';
import { extractRequirements } from './requirement-extraction.service.js';

const validResponse = {
  requirements: [
    {
      category: 'functionality',
      kind: 'requirement',
      statement: 'Customers must be able to book appointments online.',
      status: 'confirmed',
      sourceQuotations: ['Customers must be able to book appointments online.'],
      suggestedClarificationQuestion: null,
    },
    {
      category: 'timeline',
      kind: 'requirement',
      statement: 'The required launch date is not specified.',
      status: 'missing',
      sourceQuotations: [],
      suggestedClarificationQuestion: {
        question: 'What is the required launch date?',
        priority: 'high',
      },
    },
  ],
} as const;

beforeEach(() => {
  requestStructuredJsonCompletionMock.mockReset();
});

describe('extractRequirements', () => {
  it('returns validated requirements and preserves the original client input', async () => {
    const clientRequest =
      '  Customers must be able to book appointments online.\nKeep this wording unchanged.  ';
    requestStructuredJsonCompletionMock.mockResolvedValue(validResponse);

    await expect(extractRequirements(clientRequest)).resolves.toEqual(
      validResponse.requirements,
    );
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledOnce();
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledWith({
      systemInstructions: requirementExtractionSystemPrompt,
      userMessages: [clientRequest],
      responseSchema: {
        name: 'briefready_requirement_extraction',
        description: 'Requirements extracted from a client project request.',
        schema: rawRequirementExtractionJsonSchema,
      },
    });
  });

  it('preserves safe provider failures', async () => {
    const providerError = new GroqIntegrationError(
      'RATE_LIMIT_ERROR',
      'Groq rate limit exceeded',
    );
    requestStructuredJsonCompletionMock.mockRejectedValue(providerError);

    await expect(extractRequirements('Synthetic request')).rejects.toBe(
      providerError,
    );
  });

  it('preserves malformed-response failures from the provider boundary', async () => {
    const malformedResponseError = new GroqIntegrationError(
      'MALFORMED_RESPONSE',
      'Groq returned malformed JSON',
    );
    requestStructuredJsonCompletionMock.mockRejectedValue(
      malformedResponseError,
    );

    await expect(extractRequirements('Synthetic request')).rejects.toBe(
      malformedResponseError,
    );
  });

  it.each([
    {
      name: 'an unsupported requirement status',
      response: {
        requirements: [{ ...validResponse.requirements[0], status: 'pending' }],
      },
    },
    {
      name: 'a missing source quotation',
      response: {
        requirements: [
          { ...validResponse.requirements[0], sourceQuotations: [] },
        ],
      },
    },
    {
      name: 'an empty requirements collection',
      response: { requirements: [] },
    },
  ])(
    'rejects $name without exposing validation details',
    async ({ response }) => {
      requestStructuredJsonCompletionMock.mockResolvedValue(response);

      await expect(
        extractRequirements('Synthetic request'),
      ).rejects.toMatchObject({
        name: 'GroqIntegrationError',
        code: 'MALFORMED_RESPONSE',
        message: 'Groq returned an invalid requirement extraction response',
      });
    },
  );
});
