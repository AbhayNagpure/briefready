import type {
  ProviderCompletionResult,
  StructuredCompletionProvider,
} from './structured-completion.js';

const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';

interface OpenRouterProviderOptions {
  readonly apiKey: string;
  readonly model: string;
  readonly fetchImplementation?: typeof fetch;
}

type ProviderFailureCode = Extract<
  ProviderCompletionResult,
  { readonly ok: false }
>['code'];

export const isFreeOpenRouterModel = (model: string): boolean =>
  model === 'openrouter/free' || model.endsWith(':free');

const failure = (
  code: ProviderFailureCode,
  message: string,
  retryAfter?: string,
): ProviderCompletionResult => ({
  ok: false,
  code,
  message,
  ...(retryAfter === undefined ? {} : { retryAfter }),
});

const failureForStatus = (
  status: number,
  retryAfter?: string,
): ProviderCompletionResult => {
  if (status === 401) {
    return failure('AUTHENTICATION_ERROR', 'OpenRouter authentication failed');
  }
  if (status === 402 || status === 403) {
    return failure('PERMISSION_ERROR', 'OpenRouter denied the request');
  }
  if (status === 429) {
    return failure(
      'RATE_LIMIT_ERROR',
      'OpenRouter rate limit exceeded',
      retryAfter,
    );
  }
  if (status === 408) {
    return failure('TIMEOUT_ERROR', 'OpenRouter request timed out', retryAfter);
  }
  if (status === 409 || status >= 500) {
    return failure(
      'PROVIDER_UNAVAILABLE',
      'OpenRouter is temporarily unavailable',
      retryAfter,
    );
  }
  return failure('PROVIDER_ERROR', 'OpenRouter rejected the request');
};

const objectValue = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : undefined;

const numericValue = (value: unknown): number | undefined =>
  typeof value === 'number' ? value : undefined;

const parseOpenRouterResponse = (value: unknown): ProviderCompletionResult => {
  const response = objectValue(value);
  const providerError = objectValue(response?.error);
  if (providerError !== undefined) {
    return failureForStatus(
      typeof providerError.code === 'number' ? providerError.code : 500,
    );
  }

  const choices = response?.choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    return failure('EMPTY_RESPONSE', 'OpenRouter returned an empty response');
  }

  const choice = objectValue(choices[0]);
  const message = objectValue(choice?.message);
  if (
    choice?.finish_reason !== 'stop' ||
    typeof message?.content !== 'string'
  ) {
    return failure(
      'MALFORMED_RESPONSE',
      'OpenRouter did not complete the structured response',
    );
  }

  if (message.content.trim().length === 0) {
    return failure('EMPTY_RESPONSE', 'OpenRouter returned an empty response');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(message.content) as unknown;
  } catch {
    return failure('MALFORMED_RESPONSE', 'OpenRouter returned malformed JSON');
  }

  const usage = objectValue(response?.usage);
  return {
    ok: true,
    value: parsed,
    ...(usage === undefined
      ? {}
      : {
          usage: {
            promptTokens: numericValue(usage.prompt_tokens),
            completionTokens: numericValue(usage.completion_tokens),
            totalTokens: numericValue(usage.total_tokens),
          },
        }),
  };
};

export const createOpenRouterProvider = ({
  apiKey,
  model,
  fetchImplementation = fetch,
}: OpenRouterProviderOptions): StructuredCompletionProvider => {
  if (!isFreeOpenRouterModel(model)) {
    throw new Error(
      'OPENROUTER_MODEL must use openrouter/free or a :free model',
    );
  }

  return {
    name: 'openrouter',
    model,
    async complete(request, signal) {
      try {
        const response = await fetchImplementation(OPENROUTER_API_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: request.systemInstructions },
              ...request.userMessages.map((content) => ({
                role: 'user',
                content,
              })),
            ],
            response_format: {
              type: 'json_schema',
              json_schema: {
                name: request.responseSchema.name,
                ...(request.responseSchema.description === undefined
                  ? {}
                  : { description: request.responseSchema.description }),
                strict: true,
                schema: structuredClone(request.responseSchema.schema),
              },
            },
            provider: {
              require_parameters: true,
              allow_fallbacks: false,
            },
          }),
          signal,
        });

        const retryAfter =
          response.headers.get('retry-after')?.trim() || undefined;
        if (!response.ok) {
          return failureForStatus(response.status, retryAfter);
        }

        try {
          return parseOpenRouterResponse(await response.json());
        } catch {
          return failure(
            'MALFORMED_RESPONSE',
            'OpenRouter returned a malformed response',
          );
        }
      } catch (error) {
        if (
          signal.aborted ||
          (error instanceof Error && error.name === 'AbortError')
        ) {
          return failure('TIMEOUT_ERROR', 'OpenRouter request timed out');
        }
        return failure('PROVIDER_UNAVAILABLE', 'OpenRouter connection failed');
      }
    },
  };
};
