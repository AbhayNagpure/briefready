import { describe, expect, it, vi } from 'vitest';

import {
  createStructuredCompletionRequester,
  parseRetryAfterSeconds,
  StructuredCompletionError,
  type ProviderCompletionResult,
  type StructuredCompletionProvider,
  type StructuredJsonCompletionRequest,
} from './structured-completion.js';

const request: StructuredJsonCompletionRequest = {
  systemInstructions: 'Return JSON.',
  userMessages: ['Synthetic non-sensitive request'],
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

const success = (result: string): ProviderCompletionResult => ({
  ok: true,
  value: { result },
  usage: { promptTokens: 8, completionTokens: 3, totalTokens: 11 },
});

const unavailable = (): ProviderCompletionResult => ({
  ok: false,
  code: 'PROVIDER_UNAVAILABLE',
  message: 'Sanitized provider failure',
});

const provider = (
  name: StructuredCompletionProvider['name'],
  ...results: ProviderCompletionResult[]
): StructuredCompletionProvider & { complete: ReturnType<typeof vi.fn> } => {
  const complete = vi.fn();
  for (const result of results) {
    complete.mockResolvedValueOnce(result);
  }
  return { name, model: `${name}-model`, complete };
};

describe('structured completion router', () => {
  it('returns the primary provider result without calling fallbacks', async () => {
    const groq = provider('groq', success('groq'));
    const gemini = provider('gemini', success('gemini'));
    const openrouter = provider('openrouter', success('openrouter'));
    const log = vi.fn();
    const complete = createStructuredCompletionRequester(
      [groq, gemini, openrouter],
      { log },
    );

    await expect(complete(request)).resolves.toEqual({ result: 'groq' });
    expect(groq.complete).toHaveBeenCalledOnce();
    expect(gemini.complete).not.toHaveBeenCalled();
    expect(openrouter.complete).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(
      'AI provider completion',
      expect.objectContaining({
        provider: 'groq',
        model: 'groq-model',
        outcome: 'success',
        promptTokens: 8,
        completionTokens: 3,
        totalTokens: 11,
      }),
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain('Synthetic');
    expect(JSON.stringify(log.mock.calls)).not.toContain('Return JSON');
  });

  it('falls back from Groq to Gemini after a simulated Groq rate limit', async () => {
    const groq = provider('groq', {
      ok: false,
      code: 'RATE_LIMIT_ERROR',
      message: 'Groq rate limit exceeded',
      retryAfter: '30',
    });
    const gemini = provider('gemini', success('gemini'));
    const openrouter = provider('openrouter', success('openrouter'));
    const complete = createStructuredCompletionRequester(
      [groq, gemini, openrouter],
      { log: vi.fn() },
    );

    await expect(complete(request)).resolves.toEqual({ result: 'gemini' });
    expect(groq.complete).toHaveBeenCalledOnce();
    expect(gemini.complete).toHaveBeenCalledOnce();
    expect(openrouter.complete).not.toHaveBeenCalled();
  });

  it('uses OpenRouter only after both earlier providers fail', async () => {
    const groq = provider('groq', unavailable());
    const gemini = provider('gemini', unavailable());
    const openrouter = provider('openrouter', success('openrouter'));
    const complete = createStructuredCompletionRequester(
      [groq, gemini, openrouter],
      { log: vi.fn() },
    );

    await expect(complete(request)).resolves.toEqual({ result: 'openrouter' });
    expect(groq.complete).toHaveBeenCalledOnce();
    expect(gemini.complete).toHaveBeenCalledOnce();
    expect(openrouter.complete).toHaveBeenCalledOnce();
  });

  it('returns one sanitized error when every provider is unavailable', async () => {
    const providers = [
      provider('groq', unavailable()),
      provider('gemini', unavailable()),
      provider('openrouter', unavailable()),
    ] as const;
    const complete = createStructuredCompletionRequester(providers, {
      log: vi.fn(),
    });

    await expect(complete(request)).rejects.toMatchObject({
      name: 'StructuredCompletionError',
      code: 'PROVIDER_UNAVAILABLE',
      message: 'All configured AI providers are temporarily unavailable',
    });
    for (const configuredProvider of providers) {
      expect(configuredProvider.complete).toHaveBeenCalledOnce();
    }
  });

  it('honors Retry-After cooldown without repeating the provider call', async () => {
    const groq = provider('groq', {
      ok: false,
      code: 'RATE_LIMIT_ERROR',
      message: 'Rate limited',
      retryAfter: '120',
    });
    const gemini = provider('gemini', success('first'), success('second'));
    const log = vi.fn();
    const complete = createStructuredCompletionRequester([groq, gemini], {
      now: () => 1_000,
      log,
    });

    await expect(complete(request)).resolves.toEqual({ result: 'first' });
    await expect(complete(request)).resolves.toEqual({ result: 'second' });
    expect(groq.complete).toHaveBeenCalledOnce();
    expect(gemini.complete).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith(
      'AI provider skipped',
      expect.objectContaining({
        provider: 'groq',
        reason: 'cooldown',
        retryAfterSeconds: 120,
      }),
    );
  });

  it('reports missing provider configuration before inference', async () => {
    const complete = createStructuredCompletionRequester([], { log: vi.fn() });

    await expect(complete(request)).rejects.toBeInstanceOf(
      StructuredCompletionError,
    );
    await expect(complete(request)).rejects.toMatchObject({
      code: 'CONFIGURATION_ERROR',
    });
  });

  it('falls back to another configured provider on malformed or empty provider responses without cooling down', async () => {
    const groq = provider(
      'groq',
      {
        ok: false,
        code: 'MALFORMED_RESPONSE',
        message: 'Truncated JSON',
      },
      success('groq-recovered'),
    );
    const gemini = provider('gemini', {
      ok: false,
      code: 'EMPTY_RESPONSE',
      message: 'Empty completion',
    });
    const openrouter = provider('openrouter', success('openrouter'));
    const complete = createStructuredCompletionRequester(
      [groq, gemini, openrouter],
      { log: vi.fn() },
    );

    await expect(complete(request)).resolves.toEqual({ result: 'openrouter' });
    await expect(complete(request)).resolves.toEqual({
      result: 'groq-recovered',
    });
    expect(groq.complete).toHaveBeenCalledTimes(2);
    expect(gemini.complete).toHaveBeenCalledOnce();
    expect(openrouter.complete).toHaveBeenCalledOnce();
  });

  it('aggregates provider malformed failures into a bounded MALFORMED_RESPONSE error', async () => {
    const groq = provider('groq', {
      ok: false,
      code: 'MALFORMED_RESPONSE',
      message: 'Bad JSON',
    });
    const gemini = provider('gemini', {
      ok: false,
      code: 'EMPTY_RESPONSE',
      message: 'Empty response',
    });
    const complete = createStructuredCompletionRequester([groq, gemini], {
      log: vi.fn(),
    });

    await expect(complete(request)).rejects.toMatchObject({
      code: 'MALFORMED_RESPONSE',
      message: 'All configured AI providers returned an unusable response',
    });
    expect(groq.complete).toHaveBeenCalledOnce();
    expect(gemini.complete).toHaveBeenCalledOnce();
  });

  it('does not fall back after a provider returns application-invalid data', async () => {
    const groq = provider('groq', {
      ok: true,
      value: { structurallyWrongForTheFeature: true },
    });
    const gemini = provider('gemini', success('unused'));
    const complete = createStructuredCompletionRequester([groq, gemini], {
      log: vi.fn(),
    });

    await expect(complete(request)).resolves.toEqual({
      structurallyWrongForTheFeature: true,
    });
    expect(gemini.complete).not.toHaveBeenCalled();
  });

  it.each([
    ['blank system instructions', { ...request, systemInstructions: ' ' }],
    ['no user messages', { ...request, userMessages: [] }],
    ['a blank user message', { ...request, userMessages: ['valid', ' '] }],
    [
      'an invalid schema name',
      {
        ...request,
        responseSchema: { ...request.responseSchema, name: 'invalid name' },
      },
    ],
    [
      'a non-object schema',
      {
        ...request,
        responseSchema: {
          ...request.responseSchema,
          schema: null as unknown as Record<string, unknown>,
        },
      },
    ],
  ])('does not call a provider for %s', async (_name, invalidRequest) => {
    const groq = provider('groq', success('unused'));
    const complete = createStructuredCompletionRequester([groq], {
      log: vi.fn(),
    });

    await expect(complete(invalidRequest)).rejects.toMatchObject({
      code: 'INVALID_REQUEST',
    });
    expect(groq.complete).not.toHaveBeenCalled();
  });

  it('accepts bounded Retry-After values and rejects unsafe ones', () => {
    expect(parseRetryAfterSeconds('120', 0)).toBe(120);
    expect(parseRetryAfterSeconds('Thu, 01 Jan 1970 00:02:00 GMT', 0)).toBe(
      120,
    );
    expect(parseRetryAfterSeconds('3601', 0)).toBeUndefined();
    expect(parseRetryAfterSeconds('not-a-date', 0)).toBeUndefined();
  });
});
