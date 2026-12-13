import { describe, expect, it, vi } from 'vitest';

import { createOpenRouterProvider } from './openrouter.js';
import type { StructuredJsonCompletionRequest } from './structured-completion.js';
import {
  adaptiveRequirementExtractionJsonSchema,
  rawRequirementExtractionJsonSchema,
} from '../modules/briefs/requirement-extraction-response.schema.js';
import { readinessGenerationJsonSchema } from '../modules/briefs/readiness-generation.service.js';
import { scopeNegotiationGenerationJsonSchema } from '../modules/briefs/scope-negotiation-generation.service.js';

const request: StructuredJsonCompletionRequest = {
  systemInstructions: 'Return JSON.',
  userMessages: ['Synthetic input'],
  responseSchema: {
    name: 'test_response',
    schema: {
      type: 'object',
      properties: { result: { type: 'string' } },
      required: ['result'],
      additionalProperties: false,
    },
  },
};

describe('OpenRouter structured completion adapter', () => {
  it('requires structured output and disables provider-side fallback', async () => {
    const fetchImplementation = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: 'stop',
              message: { content: '{"result":"ok"}' },
            },
          ],
          usage: {
            prompt_tokens: 7,
            completion_tokens: 3,
            total_tokens: 10,
          },
        }),
        { status: 200 },
      ),
    );
    const provider = createOpenRouterProvider({
      apiKey: 'synthetic',
      model: 'openrouter/free',
      fetchImplementation,
    });
    const canonicalSchema = structuredClone(request.responseSchema.schema);

    await expect(
      provider.complete(request, new AbortController().signal),
    ).resolves.toMatchObject({
      ok: true,
      value: { result: 'ok' },
    });
    const body = JSON.parse(
      String(fetchImplementation.mock.calls[0]?.[1]?.body),
    ) as Record<string, unknown>;
    expect(body).toMatchObject({
      model: 'openrouter/free',
      provider: { require_parameters: true, allow_fallbacks: false },
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'test_response',
          strict: true,
          schema: canonicalSchema,
        },
      },
    });
    expect(request.responseSchema.schema).toEqual(canonicalSchema);
  });

  it('rejects models that could incur paid routing', () => {
    expect(() =>
      createOpenRouterProvider({
        apiKey: 'synthetic',
        model: 'paid/model',
        fetchImplementation: vi.fn(),
      }),
    ).toThrow('OPENROUTER_MODEL must use openrouter/free or a :free model');
  });

  it.each([
    ['requirement extraction', rawRequirementExtractionJsonSchema],
    ['adaptive extraction', adaptiveRequirementExtractionJsonSchema],
    ['scope negotiation', scopeNegotiationGenerationJsonSchema],
    ['readiness', readinessGenerationJsonSchema],
  ])(
    'passes the existing %s schema without mutation',
    async (_name, schema) => {
      const fetchImplementation = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: 'stop', message: { content: '{}' } }],
          }),
          { status: 200 },
        ),
      );
      const provider = createOpenRouterProvider({
        apiKey: 'synthetic',
        model: 'openrouter/free',
        fetchImplementation,
      });
      const canonicalSchema = structuredClone(schema);

      await provider.complete(
        {
          ...request,
          responseSchema: { name: 'compatibility_test', schema },
        },
        new AbortController().signal,
      );

      const body = JSON.parse(
        String(fetchImplementation.mock.calls[0]?.[1]?.body),
      ) as {
        response_format: { json_schema: { schema: unknown } };
      };
      expect(body.response_format.json_schema.schema).toEqual(canonicalSchema);
      expect(schema).toEqual(canonicalSchema);
    },
  );
});
