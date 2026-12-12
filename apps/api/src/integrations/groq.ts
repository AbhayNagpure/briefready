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

import { env } from '../config/env.js';

const GROQ_REQUEST_TIMEOUT_MS = 20_000;
const GROQ_REQUEST_DEADLINE_MS = 45_000;
const GROQ_RETRY_DELAY_MS = 500;
const GROQ_TRANSIENT_RETRY_LIMIT = 1;
// This integration owns retries so the SDK must never retry independently.
const GROQ_SDK_MAX_RETRIES = 0;
const JSON_SCHEMA_NAME_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

interface CompletionRequestOptions {
  signal: AbortSignal;
  timeout: number;
}

type CreateCompletion = (
  parameters: ChatCompletionCreateParamsNonStreaming,
  options: CompletionRequestOptions,
) => PromiseLike<ChatCompletion>;

export interface JsonResponseSchema {
  name: string;
  description?: string;
  schema: Record<string, unknown>;
}

export interface StructuredJsonCompletionRequest {
  systemInstructions: string;
  userMessages: readonly string[];
  responseSchema: JsonResponseSchema;
}

export type GroqIntegrationErrorCode =
  | 'CONFIGURATION_ERROR'
  | 'INVALID_REQUEST'
  | 'AUTHENTICATION_ERROR'
  | 'PERMISSION_ERROR'
  | 'RATE_LIMIT_ERROR'
  | 'TIMEOUT_ERROR'
  | 'EMPTY_RESPONSE'
  | 'MALFORMED_RESPONSE'
  | 'INEFFECTIVE_RESPONSE'
  | 'PROVIDER_UNAVAILABLE'
  | 'PROVIDER_ERROR';

export class GroqIntegrationError extends Error {
  readonly code: GroqIntegrationErrorCode;
  readonly retryAfterSeconds?: number;

  constructor(
    code: GroqIntegrationErrorCode,
    message: string,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'GroqIntegrationError';
    this.code = code;
    if (retryAfterSeconds !== undefined) {
      this.retryAfterSeconds = retryAfterSeconds;
    }
  }
}

const parseRetryAfterSeconds = (
  headers: Headers | undefined,
): number | undefined => {
  const value = headers?.get('retry-after')?.trim();
  if (value === undefined || value.length === 0) {
    return undefined;
  }

  if (/^\d+$/u.test(value)) {
    const seconds = Number(value);
    return Number.isSafeInteger(seconds) ? seconds : undefined;
  }

  const retryAt = Date.parse(value);
  if (!Number.isFinite(retryAt)) {
    return undefined;
  }

  return Math.max(0, Math.ceil((retryAt - Date.now()) / 1_000));
};

const nonNegativeIntegerHeader = (
  headers: Headers | undefined,
  name: string,
): number | undefined => {
  const value = headers?.get(name)?.trim();
  if (value === undefined || !/^\d+$/u.test(value)) {
    return undefined;
  }

  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
};

const durationHeader = (
  headers: Headers | undefined,
  name: string,
): string | undefined => {
  const value = headers?.get(name)?.trim();
  return value !== undefined && /^(?:\d+(?:\.\d+)?(?:ms|s|m|h))+$/u.test(value)
    ? value
    : undefined;
};

const recordRateLimitMetadata = (
  headers: Headers | undefined,
  retryAfterSeconds: number | undefined,
): void => {
  const metadata = {
    retryAfterSeconds,
    limitRequests: nonNegativeIntegerHeader(
      headers,
      'x-ratelimit-limit-requests',
    ),
    limitTokens: nonNegativeIntegerHeader(headers, 'x-ratelimit-limit-tokens'),
    remainingRequests: nonNegativeIntegerHeader(
      headers,
      'x-ratelimit-remaining-requests',
    ),
    remainingTokens: nonNegativeIntegerHeader(
      headers,
      'x-ratelimit-remaining-tokens',
    ),
    resetRequests: durationHeader(headers, 'x-ratelimit-reset-requests'),
    resetTokens: durationHeader(headers, 'x-ratelimit-reset-tokens'),
  };

  console.info('Groq rate-limit metadata', metadata);
};

const recordTokenUsage = (completion: ChatCompletion): void => {
  const usage = completion.usage;
  if (usage === undefined) {
    return;
  }

  const safeTokenCount = (value: number): number | undefined =>
    Number.isSafeInteger(value) && value >= 0 ? value : undefined;

  console.info('Groq token usage', {
    promptTokens: safeTokenCount(usage.prompt_tokens),
    completionTokens: safeTokenCount(usage.completion_tokens),
    totalTokens: safeTokenCount(usage.total_tokens),
  });
};

const validateRequest = ({
  systemInstructions,
  userMessages,
  responseSchema,
}: StructuredJsonCompletionRequest) => {
  if (systemInstructions.trim().length === 0) {
    throw new GroqIntegrationError(
      'INVALID_REQUEST',
      'System instructions must not be empty',
    );
  }

  if (
    userMessages.length === 0 ||
    userMessages.some((message) => message.trim().length === 0)
  ) {
    throw new GroqIntegrationError(
      'INVALID_REQUEST',
      'At least one non-empty user message is required',
    );
  }

  if (!JSON_SCHEMA_NAME_PATTERN.test(responseSchema.name)) {
    throw new GroqIntegrationError(
      'INVALID_REQUEST',
      'Response schema name must use 1-64 letters, numbers, underscores, or hyphens',
    );
  }
};

const mapProviderError = (error: unknown): GroqIntegrationError => {
  if (error instanceof AuthenticationError) {
    return new GroqIntegrationError(
      'AUTHENTICATION_ERROR',
      'Groq authentication failed',
    );
  }

  if (error instanceof PermissionDeniedError) {
    return new GroqIntegrationError(
      'PERMISSION_ERROR',
      'Groq denied access to the requested resource',
    );
  }

  if (
    error instanceof RateLimitError ||
    (error instanceof APIError && error.status === 429)
  ) {
    const retryAfterSeconds = parseRetryAfterSeconds(error.headers);
    recordRateLimitMetadata(error.headers, retryAfterSeconds);
    return new GroqIntegrationError(
      'RATE_LIMIT_ERROR',
      'Groq rate limit exceeded',
      retryAfterSeconds,
    );
  }

  if (
    error instanceof APIConnectionTimeoutError ||
    (error instanceof APIError && error.status === 408)
  ) {
    return new GroqIntegrationError('TIMEOUT_ERROR', 'Groq request timed out');
  }

  if (
    error instanceof APIConnectionError ||
    error instanceof InternalServerError ||
    (error instanceof APIError &&
      (error.status === 409 ||
        (typeof error.status === 'number' && error.status >= 500) ||
        error.headers?.get('x-should-retry') === 'true'))
  ) {
    return new GroqIntegrationError(
      'PROVIDER_UNAVAILABLE',
      'Groq is temporarily unavailable',
    );
  }

  if (error instanceof APIError) {
    return new GroqIntegrationError(
      'PROVIDER_ERROR',
      'Groq rejected the completion request',
    );
  }

  return new GroqIntegrationError(
    'PROVIDER_ERROR',
    'Groq completion request failed',
  );
};

const isTransientProviderError = (error: unknown): boolean => {
  if (error instanceof APIConnectionError) {
    return true;
  }

  if (!(error instanceof APIError)) {
    return false;
  }

  // A second quota-consuming request makes 429 failures worse. Surface the
  // provider's Retry-After guidance instead of retrying automatically.
  if (error.status === 429) {
    return false;
  }

  const shouldRetry = error.headers?.get('x-should-retry');

  if (shouldRetry === 'true') {
    return true;
  }

  if (shouldRetry === 'false') {
    return false;
  }

  return (
    error.status === 408 ||
    error.status === 409 ||
    (typeof error.status === 'number' && error.status >= 500)
  );
};

const createTimeoutError = () =>
  new GroqIntegrationError('TIMEOUT_ERROR', 'Groq request timed out');

const waitForRetry = (signal: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      signal.removeEventListener('abort', handleAbort);
      resolve();
    }, GROQ_RETRY_DELAY_MS);

    const handleAbort = () => {
      clearTimeout(timeout);
      signal.removeEventListener('abort', handleAbort);
      reject(createTimeoutError());
    };

    signal.addEventListener('abort', handleAbort, { once: true });

    if (signal.aborted) {
      handleAbort();
    }
  });

const parseCompletion = (completion: unknown): unknown => {
  if (
    typeof completion !== 'object' ||
    completion === null ||
    !('choices' in completion) ||
    !Array.isArray(completion.choices)
  ) {
    throw new GroqIntegrationError(
      'MALFORMED_RESPONSE',
      'Groq returned a malformed response',
    );
  }

  const choice: unknown = completion.choices[0];

  if (choice === undefined) {
    throw new GroqIntegrationError(
      'EMPTY_RESPONSE',
      'Groq returned an empty response',
    );
  }

  if (
    typeof choice !== 'object' ||
    choice === null ||
    !('finish_reason' in choice) ||
    !('message' in choice) ||
    typeof choice.message !== 'object' ||
    choice.message === null ||
    !('content' in choice.message)
  ) {
    throw new GroqIntegrationError(
      'MALFORMED_RESPONSE',
      'Groq returned a malformed response',
    );
  }

  if (choice.finish_reason !== 'stop') {
    throw new GroqIntegrationError(
      'MALFORMED_RESPONSE',
      'Groq did not complete the structured response',
    );
  }

  const content: unknown = choice.message.content;

  if (content === null || content === '') {
    throw new GroqIntegrationError(
      'EMPTY_RESPONSE',
      'Groq returned an empty response',
    );
  }

  if (typeof content !== 'string') {
    throw new GroqIntegrationError(
      'MALFORMED_RESPONSE',
      'Groq returned a malformed response',
    );
  }

  if (content.trim() === '') {
    throw new GroqIntegrationError(
      'EMPTY_RESPONSE',
      'Groq returned an empty response',
    );
  }

  try {
    return JSON.parse(content) as unknown;
  } catch {
    throw new GroqIntegrationError(
      'MALFORMED_RESPONSE',
      'Groq returned malformed JSON',
    );
  }
};

export const createGroqStructuredJsonRequester = (
  createCompletion: CreateCompletion,
  model: string,
) => {
  if (model.trim().length === 0 || model !== model.trim()) {
    throw new GroqIntegrationError(
      'CONFIGURATION_ERROR',
      'Groq model must not be empty or contain surrounding whitespace',
    );
  }

  return async ({
    systemInstructions,
    userMessages,
    responseSchema,
  }: StructuredJsonCompletionRequest): Promise<unknown> => {
    validateRequest({ systemInstructions, userMessages, responseSchema });

    const deadlineController = new AbortController();
    let deadlineExpired = false;
    let deadlineTimeout: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_resolve, reject) => {
      deadlineTimeout = setTimeout(() => {
        deadlineExpired = true;
        reject(createTimeoutError());
        deadlineController.abort();
      }, GROQ_REQUEST_DEADLINE_MS);
    });

    try {
      const parameters: ChatCompletionCreateParamsNonStreaming = {
        model,
        ...(model === 'openai/gpt-oss-120b'
          ? { reasoning_effort: 'low' as const }
          : {}),
        messages: [
          { role: 'system', content: systemInstructions },
          ...userMessages.map((content) => ({
            role: 'user' as const,
            content,
          })),
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: responseSchema.name,
            ...(responseSchema.description === undefined
              ? {}
              : { description: responseSchema.description }),
            schema: responseSchema.schema,
            strict: true,
          },
        },
      };

      for (
        let attempt = 0;
        attempt <= GROQ_TRANSIENT_RETRY_LIMIT;
        attempt += 1
      ) {
        try {
          const completion = await Promise.race([
            Promise.resolve(
              createCompletion(parameters, {
                signal: deadlineController.signal,
                timeout: GROQ_REQUEST_TIMEOUT_MS,
              }),
            ),
            deadline,
          ]);

          recordTokenUsage(completion);
          return parseCompletion(completion);
        } catch (error) {
          if (error instanceof GroqIntegrationError) {
            throw error;
          }

          if (deadlineExpired) {
            throw createTimeoutError();
          }

          if (
            attempt < GROQ_TRANSIENT_RETRY_LIMIT &&
            isTransientProviderError(error)
          ) {
            await waitForRetry(deadlineController.signal);
            continue;
          }

          throw mapProviderError(error);
        }
      }

      throw new GroqIntegrationError(
        'PROVIDER_ERROR',
        'Groq completion request failed',
      );
    } finally {
      if (deadlineTimeout !== undefined) {
        clearTimeout(deadlineTimeout);
      }
    }
  };
};

let defaultRequester:
  ReturnType<typeof createGroqStructuredJsonRequester> | undefined;

const getDefaultRequester = () => {
  if (defaultRequester !== undefined) {
    return defaultRequester;
  }

  if (env.groqApiKey === undefined) {
    throw new GroqIntegrationError(
      'CONFIGURATION_ERROR',
      'GROQ_API_KEY is required to request a completion',
    );
  }

  const client = new Groq({
    apiKey: env.groqApiKey,
    timeout: GROQ_REQUEST_TIMEOUT_MS,
    maxRetries: GROQ_SDK_MAX_RETRIES,
    logLevel: 'off',
  });

  defaultRequester = createGroqStructuredJsonRequester(
    (parameters, options) =>
      client.chat.completions.create(parameters, options),
    env.groqModel,
  );

  return defaultRequester;
};

export const requestStructuredJsonCompletion = (
  request: StructuredJsonCompletionRequest,
): Promise<unknown> => getDefaultRequester()(request);
