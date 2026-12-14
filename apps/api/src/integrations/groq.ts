import Groq, {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  AuthenticationError,
  InternalServerError,
  PermissionDeniedError,
  RateLimitError,
} from 'groq-sdk';
import type {
  ChatCompletion,
  ChatCompletionCreateParamsNonStreaming,
} from 'groq-sdk/resources/chat/completions';

import type {
  ProviderCompletionResult,
  StructuredCompletionProvider,
} from './structured-completion.js';

const GROQ_SDK_TIMEOUT_MS = 45_000;
const GROQ_SDK_MAX_RETRIES = 0;

interface CompletionRequestOptions {
  signal: AbortSignal;
  timeout: number;
}

type CreateCompletion = (
  parameters: ChatCompletionCreateParamsNonStreaming,
  options: CompletionRequestOptions,
) => PromiseLike<ChatCompletion>;

interface GroqProviderOptions {
  readonly apiKey: string;
  readonly model: string;
  readonly createCompletion?: CreateCompletion;
}

type ProviderFailureCode = Extract<
  ProviderCompletionResult,
  { readonly ok: false }
>['code'];

const retryAfterHeader = (headers: Headers | undefined): string | undefined =>
  headers?.get('retry-after')?.trim() || undefined;

const providerFailure = (
  code: ProviderFailureCode,
  message: string,
  retryAfter?: string,
): ProviderCompletionResult => ({
  ok: false,
  code,
  message,
  ...(retryAfter === undefined ? {} : { retryAfter }),
});

const isStructuredGenerationFailure = (
  error: InstanceType<typeof APIError>,
): boolean => {
  if (error.status !== 400) {
    return false;
  }

  const body = objectValue(error.error);
  const nestedError = objectValue(body?.error);
  const code = body?.code ?? nestedError?.code;
  return (
    code === 'json_validate_failed' ||
    error.message.includes('json_validate_failed')
  );
};

const mapProviderError = (error: unknown): ProviderCompletionResult => {
  if (error instanceof AuthenticationError) {
    return providerFailure(
      'AUTHENTICATION_ERROR',
      'Groq authentication failed',
    );
  }

  if (error instanceof PermissionDeniedError) {
    return providerFailure('PERMISSION_ERROR', 'Groq denied the request');
  }

  if (
    error instanceof RateLimitError ||
    (error instanceof APIError && error.status === 429)
  ) {
    return providerFailure(
      'RATE_LIMIT_ERROR',
      'Groq rate limit exceeded',
      retryAfterHeader(error.headers),
    );
  }

  if (
    error instanceof APIConnectionTimeoutError ||
    (error instanceof APIError && error.status === 408)
  ) {
    return providerFailure('TIMEOUT_ERROR', 'Groq request timed out');
  }

  if (
    error instanceof APIConnectionError ||
    error instanceof InternalServerError ||
    (error instanceof APIError &&
      (error.status === 409 ||
        (typeof error.status === 'number' && error.status >= 500) ||
        error.headers?.get('x-should-retry') === 'true'))
  ) {
    return providerFailure(
      'PROVIDER_UNAVAILABLE',
      'Groq is temporarily unavailable',
      error instanceof APIError ? retryAfterHeader(error.headers) : undefined,
    );
  }

  if (error instanceof APIError && isStructuredGenerationFailure(error)) {
    return providerFailure(
      'MALFORMED_RESPONSE',
      'Groq failed structured JSON validation',
    );
  }

  return providerFailure('PROVIDER_ERROR', 'Groq rejected the request');
};

const objectValue = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : undefined;

const numericValue = (value: unknown): number | undefined =>
  typeof value === 'number' ? value : undefined;

const parseCompletion = (value: unknown): ProviderCompletionResult => {
  const completion = objectValue(value);
  const choices = completion?.choices;
  if (!Array.isArray(choices)) {
    return providerFailure(
      'MALFORMED_RESPONSE',
      'Groq returned a malformed response',
    );
  }

  const choice = objectValue(choices[0]);
  if (choice === undefined) {
    return providerFailure('EMPTY_RESPONSE', 'Groq returned an empty response');
  }

  if (choice.finish_reason !== 'stop') {
    return providerFailure(
      'MALFORMED_RESPONSE',
      'Groq did not complete the structured response',
    );
  }

  const message = objectValue(choice.message);
  const content = message?.content;
  if (content === null || content === '') {
    return providerFailure('EMPTY_RESPONSE', 'Groq returned an empty response');
  }
  if (typeof content !== 'string') {
    return providerFailure(
      'MALFORMED_RESPONSE',
      'Groq returned a malformed response',
    );
  }
  if (content.trim().length === 0) {
    return providerFailure('EMPTY_RESPONSE', 'Groq returned an empty response');
  }

  try {
    const usage = objectValue(completion?.usage);
    return {
      ok: true,
      value: JSON.parse(content) as unknown,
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
  } catch {
    return providerFailure(
      'MALFORMED_RESPONSE',
      'Groq returned malformed JSON',
    );
  }
};

export const createGroqProvider = ({
  apiKey,
  model,
  createCompletion,
}: GroqProviderOptions): StructuredCompletionProvider => {
  const client =
    createCompletion === undefined
      ? new Groq({
          apiKey,
          timeout: GROQ_SDK_TIMEOUT_MS,
          maxRetries: GROQ_SDK_MAX_RETRIES,
          logLevel: 'off',
        })
      : undefined;
  const complete =
    createCompletion ??
    ((parameters: ChatCompletionCreateParamsNonStreaming, options) =>
      client!.chat.completions.create(parameters, options));

  return {
    name: 'groq',
    model,
    async complete(request, signal) {
      const parameters: ChatCompletionCreateParamsNonStreaming = {
        model,
        ...(model === 'openai/gpt-oss-120b'
          ? { reasoning_effort: 'low' as const }
          : {}),
        messages: [
          { role: 'system', content: request.systemInstructions },
          ...request.userMessages.map((content) => ({
            role: 'user' as const,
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
            schema: structuredClone(request.responseSchema.schema),
            strict: true,
          },
        },
      };

      try {
        const completion = await complete(parameters, {
          signal,
          timeout: GROQ_SDK_TIMEOUT_MS,
        });
        return parseCompletion(completion);
      } catch (error) {
        return mapProviderError(error);
      }
    },
  };
};
