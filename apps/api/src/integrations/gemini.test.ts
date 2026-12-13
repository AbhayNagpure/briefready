import { describe, expect, it, vi } from 'vitest';

import { adaptSchemaForGemini, createGeminiProvider } from './gemini.js';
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
      properties: {
        result: { type: 'string', maxLength: 100 },
        values: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 3,
        },
        largeValues: {
          type: 'array',
          items: { type: 'string' },
          maxItems: 100,
        },
      },
      required: ['result', 'values', 'largeValues'],
      additionalProperties: false,
    },
  },
};

describe('Gemini structured completion adapter', () => {
  it('uses responseJsonSchema without mutating the canonical schema', async () => {
    const fetchImplementation = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [
                  {
                    text: '{"result":"ok","values":["one"],"largeValues":[]}',
                  },
                ],
              },
            },
          ],
          usageMetadata: {
            promptTokenCount: 12,
            candidatesTokenCount: 6,
            totalTokenCount: 18,
          },
        }),
        { status: 200 },
      ),
    );
    const provider = createGeminiProvider({
      apiKey: 'synthetic',
      model: 'gemini-3.5-flash-lite',
      fetchImplementation,
    });
    const canonicalSchema = structuredClone(request.responseSchema.schema);

    await expect(
      provider.complete(request, new AbortController().signal),
    ).resolves.toMatchObject({
      ok: true,
      value: { result: 'ok', values: ['one'], largeValues: [] },
      usage: { promptTokens: 12, completionTokens: 6, totalTokens: 18 },
    });

    const body = JSON.parse(
      String(fetchImplementation.mock.calls[0]?.[1]?.body),
    ) as Record<string, unknown>;
    expect(body).toMatchObject({
      systemInstruction: { parts: [{ text: 'Return JSON.' }] },
      generationConfig: {
        responseMimeType: 'application/json',
        responseJsonSchema: {
          type: 'object',
          properties: {
            result: { type: 'string' },
            values: { minItems: 1, maxItems: 3 },
            largeValues: { type: 'array', items: { type: 'string' } },
          },
        },
      },
    });
    expect(request.responseSchema.schema).toEqual(canonicalSchema);
  });

  it('removes only documented unsupported assertion keywords', () => {
    expect(adaptSchemaForGemini(request.responseSchema.schema)).toMatchObject({
      properties: {
        result: { type: 'string' },
        values: { minItems: 1, maxItems: 3 },
        largeValues: { type: 'array', items: { type: 'string' } },
      },
    });
  });

  it.each([
    ['requirement extraction', rawRequirementExtractionJsonSchema],
    ['adaptive extraction', adaptiveRequirementExtractionJsonSchema],
    ['scope negotiation', scopeNegotiationGenerationJsonSchema],
    ['readiness', readinessGenerationJsonSchema],
  ])('adapts the existing %s schema without mutation', (_name, schema) => {
    const canonicalSchema = structuredClone(schema);
    const adapted = adaptSchemaForGemini(schema);

    expect(adapted).toMatchObject({ type: 'object' });
    expect(schema).toEqual(canonicalSchema);
  });

  it('returns sanitized Retry-After metadata for rate limits', async () => {
    const provider = createGeminiProvider({
      apiKey: 'synthetic',
      model: 'gemini-3.5-flash-lite',
      fetchImplementation: vi.fn().mockResolvedValue(
        new Response('', {
          status: 429,
          headers: { 'Retry-After': '45' },
        }),
      ),
    });

    await expect(
      provider.complete(request, new AbortController().signal),
    ).resolves.toEqual({
      ok: false,
      code: 'RATE_LIMIT_ERROR',
      message: 'Gemini rate limit exceeded',
      retryAfter: '45',
    });
  });
});
