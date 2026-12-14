import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  AuthenticationError,
  InternalServerError,
  PermissionDeniedError,
  RateLimitError,
} from 'groq-sdk';
import type { ChatCompletion } from 'groq-sdk/resources/chat/completions';
import { describe, expect, it, vi } from 'vitest';

import { createGroqProvider } from './groq.js';
import type { StructuredJsonCompletionRequest } from './structured-completion.js';

const request: StructuredJsonCompletionRequest = {
  systemInstructions: 'Return a structured result.',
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

const completion = (
  content: string | null,
  finishReason: ChatCompletion['choices'][number]['finish_reason'] = 'stop',
): ChatCompletion =>
  ({
    id: 'synthetic',
    object: 'chat.completion',
    created: 0,
    model: 'openai/gpt-oss-120b',
    choices: [
      {
        index: 0,
        finish_reason: finishReason,
        logprobs: null,
        message: { role: 'assistant', content },
      },
    ],
    usage: {
      prompt_tokens: 10,
      completion_tokens: 4,
      total_tokens: 14,
      queue_time: 0,
      prompt_time: 0,
      completion_time: 0,
      total_time: 0,
    },
  }) as ChatCompletion;

describe('createGroqProvider', () => {
  it('requests strict structured output once with low reasoning effort', async () => {
    const createCompletion = vi
      .fn()
      .mockResolvedValue(completion('{"result":"ok"}'));
    const provider = createGroqProvider({
      apiKey: 'synthetic',
      model: 'openai/gpt-oss-120b',
      createCompletion,
    });
    const canonicalSchema = structuredClone(request.responseSchema.schema);

    await expect(
      provider.complete(request, new AbortController().signal),
    ).resolves.toMatchObject({
      ok: true,
      value: { result: 'ok' },
      usage: { promptTokens: 10, completionTokens: 4, totalTokens: 14 },
    });
    expect(createCompletion).toHaveBeenCalledOnce();
    expect(createCompletion.mock.calls[0]?.[0]).toMatchObject({
      model: 'openai/gpt-oss-120b',
      reasoning_effort: 'low',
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
    expect(createCompletion.mock.calls[0]?.[0]).not.toHaveProperty(
      'max_completion_tokens',
    );
    expect(createCompletion.mock.calls[0]?.[0]).not.toHaveProperty(
      'max_tokens',
    );
  });

  it('returns a sanitized malformed-response failure', async () => {
    const provider = createGroqProvider({
      apiKey: 'synthetic',
      model: 'openai/gpt-oss-120b',
      createCompletion: vi.fn().mockResolvedValue(completion('not-json')),
    });

    await expect(
      provider.complete(request, new AbortController().signal),
    ).resolves.toEqual({
      ok: false,
      code: 'MALFORMED_RESPONSE',
      message: 'Groq returned malformed JSON',
    });
  });

  it.each([
    {
      name: 'authentication failure',
      error: new AuthenticationError(
        401,
        {},
        'sensitive authentication detail',
        new Headers(),
      ),
      expected: {
        code: 'AUTHENTICATION_ERROR',
        message: 'Groq authentication failed',
      },
    },
    {
      name: 'permission failure',
      error: new PermissionDeniedError(
        403,
        {},
        'sensitive permission detail',
        new Headers(),
      ),
      expected: {
        code: 'PERMISSION_ERROR',
        message: 'Groq denied the request',
      },
    },
    {
      name: 'rate limit',
      error: new RateLimitError(
        429,
        {},
        'sensitive rate-limit detail',
        new Headers({ 'retry-after': '17', 'x-should-retry': 'true' }),
      ),
      expected: {
        code: 'RATE_LIMIT_ERROR',
        message: 'Groq rate limit exceeded',
        retryAfter: '17',
      },
    },
    {
      name: 'connection timeout',
      error: new APIConnectionTimeoutError({
        message: 'sensitive timeout detail',
      }),
      expected: {
        code: 'TIMEOUT_ERROR',
        message: 'Groq request timed out',
      },
    },
    {
      name: 'connection failure',
      error: new APIConnectionError({
        message: 'sensitive connection detail',
      }),
      expected: {
        code: 'PROVIDER_UNAVAILABLE',
        message: 'Groq is temporarily unavailable',
      },
    },
    {
      name: 'server failure',
      error: new InternalServerError(
        503,
        {},
        'sensitive server detail',
        new Headers({ 'retry-after': '9' }),
      ),
      expected: {
        code: 'PROVIDER_UNAVAILABLE',
        message: 'Groq is temporarily unavailable',
        retryAfter: '9',
      },
    },
    {
      name: 'structured JSON validation failure',
      error: new APIError(
        400,
        { error: { code: 'json_validate_failed', failed_generation: '{}' } },
        'sensitive provider detail',
        new Headers(),
      ),
      expected: {
        code: 'MALFORMED_RESPONSE',
        message: 'Groq failed structured JSON validation',
      },
    },
    {
      name: 'non-transient provider rejection',
      error: new APIError(400, {}, 'sensitive provider detail', new Headers()),
      expected: {
        code: 'PROVIDER_ERROR',
        message: 'Groq rejected the request',
      },
    },
  ])('maps a $name to a sanitized failure', async ({ error, expected }) => {
    const createCompletion = vi.fn().mockRejectedValue(error);
    const provider = createGroqProvider({
      apiKey: 'synthetic',
      model: 'openai/gpt-oss-120b',
      createCompletion,
    });

    await expect(
      provider.complete(request, new AbortController().signal),
    ).resolves.toEqual({ ok: false, ...expected });
    expect(createCompletion).toHaveBeenCalledOnce();
  });

  it.each([
    ['null content', completion(null), 'EMPTY_RESPONSE'],
    ['blank content', completion('   '), 'EMPTY_RESPONSE'],
    ['incomplete completion', completion('{', 'length'), 'MALFORMED_RESPONSE'],
    [
      'missing choices',
      { ...completion('{"result":"ok"}'), choices: [] },
      'EMPTY_RESPONSE',
    ],
  ])('rejects $name', async (_name, response, code) => {
    const provider = createGroqProvider({
      apiKey: 'synthetic',
      model: 'openai/gpt-oss-120b',
      createCompletion: vi.fn().mockResolvedValue(response),
    });

    await expect(
      provider.complete(request, new AbortController().signal),
    ).resolves.toMatchObject({ ok: false, code });
  });
});
