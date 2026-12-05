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
  | 'PROVIDER_UNAVAILABLE'
  | 'PROVIDER_ERROR';

export class GroqIntegrationError extends Error {
  readonly code: GroqIntegrationErrorCode;

  constructor(code: GroqIntegrationErrorCode, message: string) {
    super(message);
    this.name = 'GroqIntegrationError';
    this.code = code;
  }
}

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

  if (error instanceof RateLimitError) {
    return new GroqIntegrationError(
      'RATE_LIMIT_ERROR',
      'Groq rate limit exceeded',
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
    error.status === 429 ||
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
