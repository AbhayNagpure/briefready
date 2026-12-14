import { env } from '../config/env.js';
import { createGeminiProvider } from './gemini.js';
import { createGroqProvider } from './groq.js';
import { createOpenRouterProvider } from './openrouter.js';

const JSON_SCHEMA_NAME_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const DEFAULT_DEADLINE_MS = 45_000;
const DEFAULT_ATTEMPT_TIMEOUT_MS = 15_000;
const MAX_PROVIDER_ATTEMPTS = 3;
const MAX_RETRY_AFTER_SECONDS = 3_600;
const DEFAULT_RATE_LIMIT_COOLDOWN_SECONDS = 30;
const DEFAULT_TRANSIENT_COOLDOWN_SECONDS = 5;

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

export type StructuredCompletionErrorCode =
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

export class StructuredCompletionError extends Error {
  readonly code: StructuredCompletionErrorCode;
  readonly retryAfterSeconds?: number;

  constructor(
    code: StructuredCompletionErrorCode,
    message: string,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'StructuredCompletionError';
    this.code = code;
    if (retryAfterSeconds !== undefined) {
      this.retryAfterSeconds = retryAfterSeconds;
    }
  }
}

export interface ProviderTokenUsage {
  readonly promptTokens?: number | undefined;
  readonly completionTokens?: number | undefined;
  readonly totalTokens?: number | undefined;
}

export interface ProviderCompletion {
  readonly ok: true;
  readonly value: unknown;
  readonly usage?: ProviderTokenUsage;
}

export interface ProviderFailure {
  readonly ok: false;
  readonly code: Exclude<
    StructuredCompletionErrorCode,
    'CONFIGURATION_ERROR' | 'INVALID_REQUEST' | 'INEFFECTIVE_RESPONSE'
  >;
  readonly message: string;
  readonly retryAfter?: string;
}

export type ProviderCompletionResult = ProviderCompletion | ProviderFailure;

export interface StructuredCompletionProvider {
  readonly name: 'groq' | 'gemini' | 'openrouter';
  readonly model: string;
  complete(
    request: StructuredJsonCompletionRequest,
    signal: AbortSignal,
  ): Promise<ProviderCompletionResult>;
}

interface Cooldown {
  readonly code: ProviderFailure['code'];
  readonly until: number;
}

interface RouterOptions {
  readonly deadlineMs?: number;
  readonly attemptTimeoutMs?: number;
  readonly now?: () => number;
  readonly log?: (message: string, metadata: Record<string, unknown>) => void;
}

const validateRequest = ({
  systemInstructions,
  userMessages,
  responseSchema,
}: StructuredJsonCompletionRequest): void => {
  if (systemInstructions.trim().length === 0) {
    throw new StructuredCompletionError(
      'INVALID_REQUEST',
      'System instructions must not be empty',
    );
  }

  if (
    userMessages.length === 0 ||
    userMessages.some((message) => message.trim().length === 0)
  ) {
    throw new StructuredCompletionError(
      'INVALID_REQUEST',
      'At least one non-empty user message is required',
    );
  }

  if (!JSON_SCHEMA_NAME_PATTERN.test(responseSchema.name)) {
    throw new StructuredCompletionError(
      'INVALID_REQUEST',
      'Response schema name must use 1-64 letters, numbers, underscores, or hyphens',
    );
  }

  if (
    typeof responseSchema.schema !== 'object' ||
    responseSchema.schema === null
  ) {
    throw new StructuredCompletionError(
      'INVALID_REQUEST',
      'Response schema must be a JSON Schema object',
    );
  }
};

const safeTokenCount = (value: number | undefined): number | undefined =>
  Number.isSafeInteger(value) && (value ?? -1) >= 0 ? value : undefined;

export const parseRetryAfterSeconds = (
  value: string | undefined,
  now = Date.now(),
): number | undefined => {
  const normalized = value?.trim();
  if (normalized === undefined || normalized.length === 0) {
    return undefined;
  }

  if (/^\d+$/u.test(normalized)) {
    const seconds = Number(normalized);
    return Number.isSafeInteger(seconds) && seconds <= MAX_RETRY_AFTER_SECONDS
      ? seconds
      : undefined;
  }

  const retryAt = Date.parse(normalized);
  if (!Number.isFinite(retryAt)) {
    return undefined;
  }

  const seconds = Math.max(0, Math.ceil((retryAt - now) / 1_000));
  return seconds <= MAX_RETRY_AFTER_SECONDS ? seconds : undefined;
};

const fallbackAllowed = (code: ProviderFailure['code']): boolean =>
  code === 'RATE_LIMIT_ERROR' ||
  code === 'TIMEOUT_ERROR' ||
  code === 'PROVIDER_UNAVAILABLE' ||
  code === 'EMPTY_RESPONSE' ||
  code === 'MALFORMED_RESPONSE';

const cooldownAllowed = (code: ProviderFailure['code']): boolean =>
  code === 'RATE_LIMIT_ERROR' ||
  code === 'TIMEOUT_ERROR' ||
  code === 'PROVIDER_UNAVAILABLE';

const defaultCooldownSeconds = (code: ProviderFailure['code']): number =>
  code === 'RATE_LIMIT_ERROR'
    ? DEFAULT_RATE_LIMIT_COOLDOWN_SECONDS
    : DEFAULT_TRANSIENT_COOLDOWN_SECONDS;

const requestWithTimeout = async (
  provider: StructuredCompletionProvider,
  request: StructuredJsonCompletionRequest,
  timeoutMs: number,
): Promise<ProviderCompletionResult> => {
  const controller = new AbortController();
  let timeout: ReturnType<typeof setTimeout> | undefined;

  const timedOut = new Promise<ProviderFailure>((resolve) => {
    timeout = setTimeout(() => {
      controller.abort();
      resolve({
        ok: false,
        code: 'TIMEOUT_ERROR',
        message: `${provider.name} request timed out`,
      });
    }, timeoutMs);
  });

  try {
    return await Promise.race([
      provider.complete(request, controller.signal),
      timedOut,
    ]);
  } catch {
    return {
      ok: false,
      code: 'PROVIDER_UNAVAILABLE',
      message: `${provider.name} connection failed`,
    };
  } finally {
    if (timeout !== undefined) {
      clearTimeout(timeout);
    }
  }
};

const aggregateFailure = (
  failures: readonly ProviderFailure[],
  now: number,
  cooldowns: ReadonlyMap<string, Cooldown>,
): StructuredCompletionError => {
  const codes = failures.map(({ code }) => code);
  const code: StructuredCompletionErrorCode = codes.every(
    (failureCode) => failureCode === 'RATE_LIMIT_ERROR',
  )
    ? 'RATE_LIMIT_ERROR'
    : codes.every((failureCode) => failureCode === 'TIMEOUT_ERROR')
      ? 'TIMEOUT_ERROR'
      : codes.every((failureCode) => failureCode === 'EMPTY_RESPONSE')
        ? 'EMPTY_RESPONSE'
        : codes.every(
              (failureCode) =>
                failureCode === 'EMPTY_RESPONSE' ||
                failureCode === 'MALFORMED_RESPONSE',
            )
          ? 'MALFORMED_RESPONSE'
          : 'PROVIDER_UNAVAILABLE';

  const retryAfterSeconds = [...cooldowns.values()]
    .map(({ until }) => Math.max(0, Math.ceil((until - now) / 1_000)))
    .filter((seconds) => seconds > 0)
    .sort((left, right) => left - right)[0];

  const message =
    code === 'EMPTY_RESPONSE' || code === 'MALFORMED_RESPONSE'
      ? 'All configured AI providers returned an unusable response'
      : 'All configured AI providers are temporarily unavailable';

  return new StructuredCompletionError(code, message, retryAfterSeconds);
};

export const createStructuredCompletionRequester = (
  providers: readonly StructuredCompletionProvider[],
  options: RouterOptions = {},
) => {
  if (providers.length > MAX_PROVIDER_ATTEMPTS) {
    throw new StructuredCompletionError(
      'CONFIGURATION_ERROR',
      `At most ${MAX_PROVIDER_ATTEMPTS} AI providers may be configured`,
    );
  }
  if (new Set(providers.map(({ name }) => name)).size !== providers.length) {
    throw new StructuredCompletionError(
      'CONFIGURATION_ERROR',
      'Each AI provider may be configured only once',
    );
  }

  const deadlineMs = options.deadlineMs ?? DEFAULT_DEADLINE_MS;
  const attemptTimeoutMs =
    options.attemptTimeoutMs ?? DEFAULT_ATTEMPT_TIMEOUT_MS;
  const now = options.now ?? Date.now;
  const log =
    options.log ??
    ((message: string, metadata: Record<string, unknown>) =>
      console.info(message, metadata));
  const cooldowns = new Map<string, Cooldown>();

  return async (request: StructuredJsonCompletionRequest): Promise<unknown> => {
    validateRequest(request);

    if (providers.length === 0) {
      throw new StructuredCompletionError(
        'CONFIGURATION_ERROR',
        'At least one AI provider API key must be configured',
      );
    }

    const startedAt = now();
    const deadlineAt = startedAt + deadlineMs;
    const failures: ProviderFailure[] = [];
    let attempts = 0;

    for (const provider of providers) {
      if (attempts >= MAX_PROVIDER_ATTEMPTS) {
        break;
      }

      const currentTime = now();
      const cooldown = cooldowns.get(provider.name);
      if (cooldown !== undefined && cooldown.until > currentTime) {
        const retryAfterSeconds = Math.ceil(
          (cooldown.until - currentTime) / 1_000,
        );
        failures.push({
          ok: false,
          code: cooldown.code,
          message: `${provider.name} is cooling down`,
          retryAfter: String(retryAfterSeconds),
        });
        log('AI provider skipped', {
          provider: provider.name,
          model: provider.model,
          reason: 'cooldown',
          retryAfterSeconds,
        });
        continue;
      }

      const remainingMs = deadlineAt - currentTime;
      if (remainingMs <= 0) {
        failures.push({
          ok: false,
          code: 'TIMEOUT_ERROR',
          message: 'Shared AI request deadline expired',
        });
        break;
      }

      attempts += 1;
      const attemptStartedAt = now();
      const result = await requestWithTimeout(
        provider,
        request,
        Math.min(attemptTimeoutMs, remainingMs),
      );
      const latencyMs = Math.max(0, now() - attemptStartedAt);

      if (result.ok) {
        log('AI provider completion', {
          provider: provider.name,
          model: provider.model,
          latencyMs,
          outcome: 'success',
          promptTokens: safeTokenCount(result.usage?.promptTokens),
          completionTokens: safeTokenCount(result.usage?.completionTokens),
          totalTokens: safeTokenCount(result.usage?.totalTokens),
        });
        return result.value;
      }

      failures.push(result);
      const retryAfterSeconds = parseRetryAfterSeconds(
        result.retryAfter,
        now(),
      );
      const cooldownSeconds = cooldownAllowed(result.code)
        ? (retryAfterSeconds ?? defaultCooldownSeconds(result.code))
        : undefined;

      if (cooldownSeconds !== undefined && cooldownSeconds > 0) {
        cooldowns.set(provider.name, {
          code: result.code,
          until: now() + cooldownSeconds * 1_000,
        });
      }

      log('AI provider completion', {
        provider: provider.name,
        model: provider.model,
        latencyMs,
        outcome: 'failure',
        fallbackReason: result.code,
        retryAfterSeconds,
        cooldownSeconds,
      });

      if (!fallbackAllowed(result.code)) {
        throw new StructuredCompletionError(
          result.code,
          result.message,
          retryAfterSeconds,
        );
      }
    }

    throw aggregateFailure(failures, now(), cooldowns);
  };
};

const configuredProviders = (): readonly StructuredCompletionProvider[] => {
  const providers: StructuredCompletionProvider[] = [];

  if (env.groqApiKey !== undefined) {
    providers.push(
      createGroqProvider({ apiKey: env.groqApiKey, model: env.groqModel }),
    );
  }
  if (env.geminiApiKey !== undefined) {
    providers.push(
      createGeminiProvider({
        apiKey: env.geminiApiKey,
        model: env.geminiModel,
      }),
    );
  }
  if (env.openRouterEnabled && env.openRouterApiKey !== undefined) {
    providers.push(
      createOpenRouterProvider({
        apiKey: env.openRouterApiKey,
        model: env.openRouterModel,
      }),
    );
  }

  return providers;
};

let defaultRequester:
  ReturnType<typeof createStructuredCompletionRequester> | undefined;

export const requestStructuredJsonCompletion = (
  request: StructuredJsonCompletionRequest,
): Promise<unknown> => {
  defaultRequester ??= createStructuredCompletionRequester(
    configuredProviders(),
  );
  return defaultRequester(request);
};
