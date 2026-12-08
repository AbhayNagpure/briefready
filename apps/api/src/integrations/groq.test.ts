import type Groq from 'groq-sdk';
import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  AuthenticationError,
  ConflictError,
  InternalServerError,
  PermissionDeniedError,
  RateLimitError,
} from 'groq-sdk';
import type { ChatCompletionCreateParamsNonStreaming } from 'groq-sdk/resources/chat/completions';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config/env.js', () => ({
  env: Object.freeze({
    groqApiKey: 'test-api-key',
    groqModel: 'test-model',
    port: 3000,
  }),
}));

import {
  createGroqStructuredJsonRequester,
  GroqIntegrationError,
  requestStructuredJsonCompletion,
} from './groq.js';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const request = {
  systemInstructions: 'Return structured JSON.',
  userMessages: ['Return the synthetic result.', 'Use a concise value.'],
  responseSchema: {
    name: 'test_response',
    description: 'A synthetic test response.',
    schema: {
      type: 'object',
      properties: {
        result: { type: 'string' },
      },
      required: ['result'],
      additionalProperties: false,
    },
  },
} as const;

const createCompletion = (
  content: string | null,
  finishReason: Groq.Chat.ChatCompletion.Choice['finish_reason'] = 'stop',
  usage?: Groq.CompletionUsage,
): Groq.Chat.ChatCompletion => ({
  id: 'completion-1',
  choices: [
    {
      finish_reason: finishReason,
      index: 0,
      logprobs: null,
      message: {
        role: 'assistant',
        content,
      },
    },
  ],
  created: 0,
  model: 'test-model',
  object: 'chat.completion',
  ...(usage === undefined ? {} : { usage }),
});

const expectIntegrationError = async (
  promise: Promise<unknown>,
  code: GroqIntegrationError['code'],
) => {
  await expect(promise).rejects.toMatchObject({
    name: 'GroqIntegrationError',
    code,
  });
};

const expectRetriedIntegrationError = async (
  providerError: Error,
  code: GroqIntegrationError['code'],
  message: string,
) => {
  vi.useFakeTimers();
  const complete = vi.fn(async () => Promise.reject(providerError));
  const requestStructuredJson = createGroqStructuredJsonRequester(
    complete,
    'test-model',
  );
  const assertion = expect(
    requestStructuredJson(request),
  ).rejects.toMatchObject({
    name: 'GroqIntegrationError',
    code,
    message,
  });

  await vi.advanceTimersByTimeAsync(500);
  await assertion;
  expect(complete).toHaveBeenCalledTimes(2);
};

describe('createGroqStructuredJsonRequester', () => {
  it('requests and parses a structured JSON completion', async () => {
    const complete = vi.fn<
      (
        parameters: ChatCompletionCreateParamsNonStreaming,
        options: { signal: AbortSignal; timeout: number },
      ) => Promise<Groq.Chat.ChatCompletion>
    >(async () => createCompletion('{"result":"ok"}'));
    const requestStructuredJson = createGroqStructuredJsonRequester(
      complete,
      'test-model',
    );

    await expect(requestStructuredJson(request)).resolves.toEqual({
      result: 'ok',
    });
    expect(complete).toHaveBeenCalledOnce();
    expect(complete).toHaveBeenCalledWith(
      {
        model: 'test-model',
        messages: [
          { role: 'system', content: request.systemInstructions },
          { role: 'user', content: request.userMessages[0] },
          { role: 'user', content: request.userMessages[1] },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: request.responseSchema.name,
            description: request.responseSchema.description,
            schema: request.responseSchema.schema,
            strict: true,
          },
        },
      },
      {
        signal: expect.any(AbortSignal),
        timeout: 20_000,
      },
    );
    expect(complete.mock.calls[0]?.[0]).not.toHaveProperty(
      'max_completion_tokens',
    );
  });

  it('uses low reasoning effort for GPT-OSS 120B without changing strict output', async () => {
    const complete = vi.fn<
      (
        parameters: ChatCompletionCreateParamsNonStreaming,
        options: { signal: AbortSignal; timeout: number },
      ) => Promise<Groq.Chat.ChatCompletion>
    >(async () => createCompletion('{"result":"ok"}'));
    const requestStructuredJson = createGroqStructuredJsonRequester(
      complete,
      'openai/gpt-oss-120b',
    );

    await requestStructuredJson(request);

    expect(complete.mock.calls[0]?.[0]).toMatchObject({
      model: 'openai/gpt-oss-120b',
      reasoning_effort: 'low',
      response_format: {
        type: 'json_schema',
        json_schema: { strict: true },
      },
    });
    expect(complete.mock.calls[0]?.[0]).not.toHaveProperty(
      'max_completion_tokens',
    );
    expect(complete.mock.calls[0]?.[0]).not.toHaveProperty('max_tokens');
  });

  it.each([
    {
      name: 'blank system instructions',
      invalidRequest: { ...request, systemInstructions: '   ' },
    },
    {
      name: 'no user messages',
      invalidRequest: { ...request, userMessages: [] },
    },
    {
      name: 'a blank user message',
      invalidRequest: { ...request, userMessages: ['valid', '   '] },
    },
    {
      name: 'an invalid response schema name',
      invalidRequest: {
        ...request,
        responseSchema: { ...request.responseSchema, name: 'invalid name' },
      },
    },
  ])('rejects $name before calling Groq', async ({ invalidRequest }) => {
    const complete = vi.fn(async () => createCompletion('{"result":"ok"}'));
    const requestStructuredJson = createGroqStructuredJsonRequester(
      complete,
      'test-model',
    );

    await expectIntegrationError(
      requestStructuredJson(invalidRequest),
      'INVALID_REQUEST',
    );
    expect(complete).not.toHaveBeenCalled();
  });

  it('maps authentication failures to a safe integration error', async () => {
    const providerError = new AuthenticationError(
      401,
      {},
      'provider authentication details',
      new Headers(),
    );
    const complete = vi.fn(async () => Promise.reject(providerError));
    const requestStructuredJson = createGroqStructuredJsonRequester(
      complete,
      'test-model',
    );

    await expect(requestStructuredJson(request)).rejects.toMatchObject({
      code: 'AUTHENTICATION_ERROR',
      message: 'Groq authentication failed',
    });
    expect(complete).toHaveBeenCalledOnce();
  });

  it('distinguishes permission failures from authentication failures', async () => {
    const providerError = new PermissionDeniedError(
      403,
      {},
      'provider permission details',
      new Headers(),
    );
    const complete = vi.fn(async () => Promise.reject(providerError));
    const requestStructuredJson = createGroqStructuredJsonRequester(
      complete,
      'test-model',
    );

    await expect(requestStructuredJson(request)).rejects.toMatchObject({
      code: 'PERMISSION_ERROR',
      message: 'Groq denied access to the requested resource',
    });
    expect(complete).toHaveBeenCalledOnce();
  });

  it('does not retry rate limits and retains sanitized retry metadata', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const providerError = new RateLimitError(
      429,
      {},
      'provider rate-limit details',
      new Headers({
        'retry-after': '17',
        'x-should-retry': 'true',
        'x-ratelimit-limit-requests': '1000',
        'x-ratelimit-remaining-requests': '0',
        'x-ratelimit-reset-requests': '2m59.56s',
      }),
    );
    const complete = vi.fn(async () => Promise.reject(providerError));
    const requestStructuredJson = createGroqStructuredJsonRequester(
      complete,
      'test-model',
    );

    await expect(requestStructuredJson(request)).rejects.toMatchObject({
      code: 'RATE_LIMIT_ERROR',
      message: 'Groq rate limit exceeded',
      retryAfterSeconds: 17,
    });
    expect(complete).toHaveBeenCalledOnce();
    expect(info).toHaveBeenCalledWith('Groq rate-limit metadata', {
      retryAfterSeconds: 17,
      limitRequests: 1000,
      limitTokens: undefined,
      remainingRequests: 0,
      remainingTokens: undefined,
      resetRequests: '2m59.56s',
      resetTokens: undefined,
    });
    expect(JSON.stringify(info.mock.calls)).not.toContain(
      'provider rate-limit details',
    );
  });

  it('accepts an HTTP-date Retry-After value', async () => {
    vi.setSystemTime(new Date('2026-12-08T10:00:00.000Z'));
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const providerError = new RateLimitError(
      429,
      {},
      'provider rate-limit details',
      new Headers({ 'retry-after': 'Tue, 08 Dec 2026 10:00:09 GMT' }),
    );
    const requestStructuredJson = createGroqStructuredJsonRequester(
      async () => Promise.reject(providerError),
      'test-model',
    );

    await expect(requestStructuredJson(request)).rejects.toMatchObject({
      code: 'RATE_LIMIT_ERROR',
      retryAfterSeconds: 9,
    });
  });

  it('does not retry a generic HTTP 429 when retry is requested', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const providerError = new APIError(
      429,
      {},
      'provider rate-limit details',
      new Headers({ 'x-should-retry': 'true' }),
    );
    const complete = vi.fn(async () => Promise.reject(providerError));
    const requestStructuredJson = createGroqStructuredJsonRequester(
      complete,
      'test-model',
    );

    await expect(requestStructuredJson(request)).rejects.toMatchObject({
      code: 'RATE_LIMIT_ERROR',
    });
    expect(complete).toHaveBeenCalledOnce();
  });

  it('records only sanitized token counts', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const requestStructuredJson = createGroqStructuredJsonRequester(
      async () =>
        createCompletion('{"result":"ok"}', 'stop', {
          prompt_tokens: 120,
          completion_tokens: 30,
          total_tokens: 150,
        }),
      'test-model',
    );

    await requestStructuredJson(request);

    expect(info).toHaveBeenCalledWith('Groq token usage', {
      promptTokens: 120,
      completionTokens: 30,
      totalTokens: 150,
    });
    const logged = JSON.stringify(info.mock.calls);
    expect(logged).not.toContain(request.systemInstructions);
    expect(logged).not.toContain(request.userMessages[0]);
    expect(logged).not.toContain('test-api-key');
  });

  it('maps timeouts to a safe integration error', async () => {
    const providerError = new APIConnectionTimeoutError({
      message: 'provider timeout details',
    });
    await expectRetriedIntegrationError(
      providerError,
      'TIMEOUT_ERROR',
      'Groq request timed out',
    );
  });

  it('maps exhausted HTTP 408 responses to a timeout error', async () => {
    const providerError = new APIError(
      408,
      {},
      'provider request-timeout details',
      new Headers(),
    );

    await expectRetriedIntegrationError(
      providerError,
      'TIMEOUT_ERROR',
      'Groq request timed out',
    );
  });

  it('maps exhausted transient failures to provider unavailable', async () => {
    const providerError = new APIConnectionError({
      message: 'provider connection details',
    });
    await expectRetriedIntegrationError(
      providerError,
      'PROVIDER_UNAVAILABLE',
      'Groq is temporarily unavailable',
    );
  });

  it.each([
    {
      name: 'HTTP 409 conflicts',
      providerError: new ConflictError(
        409,
        {},
        'provider conflict details',
        new Headers(),
      ),
    },
    {
      name: 'HTTP 5xx responses',
      providerError: new InternalServerError(
        503,
        {},
        'provider unavailable details',
        new Headers(),
      ),
    },
  ])(
    'maps exhausted $name to provider unavailable',
    async ({ providerError }) => {
      await expectRetriedIntegrationError(
        providerError,
        'PROVIDER_UNAVAILABLE',
        'Groq is temporarily unavailable',
      );
    },
  );

  it('does not retry when Groq explicitly disables retries', async () => {
    const providerError = new InternalServerError(
      503,
      {},
      'provider unavailable details',
      new Headers({ 'x-should-retry': 'false' }),
    );
    const complete = vi.fn(async () => Promise.reject(providerError));
    const requestStructuredJson = createGroqStructuredJsonRequester(
      complete,
      'test-model',
    );

    await expect(requestStructuredJson(request)).rejects.toMatchObject({
      code: 'PROVIDER_UNAVAILABLE',
      message: 'Groq is temporarily unavailable',
    });
    expect(complete).toHaveBeenCalledOnce();
  });

  it('retries when Groq explicitly marks an error as retryable', async () => {
    const providerError = new APIError(
      400,
      {},
      'provider retryable details',
      new Headers({ 'x-should-retry': 'true' }),
    );

    await expectRetriedIntegrationError(
      providerError,
      'PROVIDER_UNAVAILABLE',
      'Groq is temporarily unavailable',
    );
  });

  it('retries a transient failure once and returns the second response', async () => {
    vi.useFakeTimers();
    const providerError = new InternalServerError(
      503,
      {},
      'provider unavailable details',
      new Headers(),
    );
    const complete = vi
      .fn()
      .mockRejectedValueOnce(providerError)
      .mockResolvedValueOnce(createCompletion('{"result":"recovered"}'));
    const requestStructuredJson = createGroqStructuredJsonRequester(
      complete,
      'test-model',
    );
    const assertion = expect(requestStructuredJson(request)).resolves.toEqual({
      result: 'recovered',
    });

    await vi.advanceTimersByTimeAsync(500);
    await assertion;
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it('enforces the fixed end-to-end deadline and aborts the request', async () => {
    vi.useFakeTimers();
    let requestSignal: AbortSignal | undefined;
    const complete = vi.fn(
      (
        _parameters: ChatCompletionCreateParamsNonStreaming,
        options: { signal: AbortSignal; timeout: number },
      ) => {
        requestSignal = options.signal;
        return new Promise<Groq.Chat.ChatCompletion>(() => undefined);
      },
    );
    const requestStructuredJson = createGroqStructuredJsonRequester(
      complete,
      'test-model',
    );
    const assertion = expectIntegrationError(
      requestStructuredJson(request),
      'TIMEOUT_ERROR',
    );

    await vi.advanceTimersByTimeAsync(45_000);
    await assertion;
    expect(complete).toHaveBeenCalledOnce();
    expect(requestSignal?.aborted).toBe(true);
  });

  it.each([null, '', '   '])('rejects empty responses', async (content) => {
    const requestStructuredJson = createGroqStructuredJsonRequester(
      async () => createCompletion(content),
      'test-model',
    );

    await expectIntegrationError(
      requestStructuredJson(request),
      'EMPTY_RESPONSE',
    );
  });

  it('rejects malformed JSON responses', async () => {
    const requestStructuredJson = createGroqStructuredJsonRequester(
      async () => createCompletion('not valid JSON'),
      'test-model',
    );

    await expectIntegrationError(
      requestStructuredJson(request),
      'MALFORMED_RESPONSE',
    );
  });

  it('rejects incomplete responses', async () => {
    const requestStructuredJson = createGroqStructuredJsonRequester(
      async () => createCompletion('{"result":"partial"}', 'length'),
      'test-model',
    );

    await expectIntegrationError(
      requestStructuredJson(request),
      'MALFORMED_RESPONSE',
    );
  });

  it('rejects a successful response without choices as empty', async () => {
    const completion = { ...createCompletion('{"result":"ok"}'), choices: [] };
    const requestStructuredJson = createGroqStructuredJsonRequester(
      async () => completion,
      'test-model',
    );

    await expectIntegrationError(
      requestStructuredJson(request),
      'EMPTY_RESPONSE',
    );
  });

  it.each([
    {
      name: 'a non-array choices property',
      completion: { choices: null },
    },
    {
      name: 'a missing choice message',
      completion: { choices: [{ finish_reason: 'stop' }] },
    },
    {
      name: 'a missing message content property',
      completion: {
        choices: [{ finish_reason: 'stop', message: {} }],
      },
    },
    {
      name: 'non-string message content',
      completion: {
        choices: [{ finish_reason: 'stop', message: { content: 42 } }],
      },
    },
  ])('rejects $name as malformed', async ({ completion }) => {
    const requestStructuredJson = createGroqStructuredJsonRequester(
      async () => completion as unknown as Groq.Chat.ChatCompletion,
      'test-model',
    );

    await expectIntegrationError(
      requestStructuredJson(request),
      'MALFORMED_RESPONSE',
    );
  });
});

describe('default Groq client boundary', () => {
  it('disables SDK retries, applies the attempt timeout, and suppresses logs', async () => {
    vi.useFakeTimers();
    vi.stubEnv('GROQ_LOG', 'debug');
    const providerMessage = 'raw provider response must not escape';
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(JSON.stringify({ error: { message: providerMessage } }), {
          status: 503,
          headers: { 'content-type': 'application/json' },
        }),
    );
    const logSpies = [
      vi.spyOn(console, 'debug').mockImplementation(() => undefined),
      vi.spyOn(console, 'info').mockImplementation(() => undefined),
      vi.spyOn(console, 'warn').mockImplementation(() => undefined),
      vi.spyOn(console, 'error').mockImplementation(() => undefined),
    ];
    const assertion = expect(
      requestStructuredJsonCompletion(request),
    ).rejects.toMatchObject({
      code: 'PROVIDER_UNAVAILABLE',
      message: 'Groq is temporarily unavailable',
    });

    await vi.advanceTimersByTimeAsync(500);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mock.calls.forEach(([, init]) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('x-stainless-retry-count')).toBe('0');
      expect(headers.get('x-stainless-timeout')).toBe('20');
    });
    logSpies.forEach((spy) => expect(spy).not.toHaveBeenCalled());
  });
});
