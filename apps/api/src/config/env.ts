import { config as loadEnvironment } from 'dotenv';
import { fileURLToPath } from 'node:url';

const environmentPath = fileURLToPath(
  new URL('../../../../.env', import.meta.url),
);

loadEnvironment({ path: environmentPath, quiet: true });

const DEFAULT_PORT = 3000;
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_OPENROUTER_MODEL = 'openrouter/free';
const DEFAULT_ALLOWED_ORIGIN = 'http://localhost:5173';
const DEFAULT_REQUEST_BODY_LIMIT_BYTES = 512 * 1024;
const DEFAULT_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_ANALYZE_RATE_LIMIT_MAX = 30;
const DEFAULT_CLARIFY_RATE_LIMIT_MAX = 40;
const DEFAULT_INTERVIEW_RATE_LIMIT_MAX = 80;
const DEFAULT_NEGOTIATE_RATE_LIMIT_MAX = 30;
const DEFAULT_READINESS_RATE_LIMIT_MAX = 30;
const INTEGER_PATTERN = /^(0|[1-9]\d*)$/;
const WHITESPACE_PATTERN = /\s/;

type NodeEnvironment = 'development' | 'test' | 'production';

interface ServerEnvironmentSource {
  readonly NODE_ENV?: string | undefined;
  readonly PORT?: string | undefined;
  readonly GROQ_API_KEY?: string | undefined;
  readonly GROQ_MODEL?: string | undefined;
  readonly GEMINI_API_KEY?: string | undefined;
  readonly GEMINI_MODEL?: string | undefined;
  readonly OPENROUTER_API_KEY?: string | undefined;
  readonly OPENROUTER_MODEL?: string | undefined;
  readonly OPENROUTER_ENABLED?: string | undefined;
  readonly CORS_ALLOWED_ORIGINS?: string | undefined;
  readonly TRUST_PROXY_HOPS?: string | undefined;
  readonly REQUEST_BODY_LIMIT_BYTES?: string | undefined;
  readonly RATE_LIMIT_WINDOW_MS?: string | undefined;
  readonly ANALYZE_RATE_LIMIT_MAX?: string | undefined;
  readonly CLARIFY_RATE_LIMIT_MAX?: string | undefined;
  readonly INTERVIEW_RATE_LIMIT_MAX?: string | undefined;
  readonly NEGOTIATE_RATE_LIMIT_MAX?: string | undefined;
  readonly READINESS_RATE_LIMIT_MAX?: string | undefined;
}

export interface ServerEnvironment {
  readonly nodeEnvironment: NodeEnvironment;
  readonly port: number;
  readonly groqApiKey: string | undefined;
  readonly groqModel: string;
  readonly geminiApiKey: string | undefined;
  readonly geminiModel: string;
  readonly openRouterApiKey: string | undefined;
  readonly openRouterModel: string;
  readonly openRouterEnabled: boolean;
  readonly allowedOrigins: readonly string[];
  readonly trustProxyHops: number;
  readonly requestBodyLimitBytes: number;
  readonly rateLimitWindowMs: number;
  readonly analyzeRateLimitMax: number;
  readonly clarifyRateLimitMax: number;
  readonly interviewRateLimitMax: number;
  readonly negotiateRateLimitMax: number;
  readonly readinessRateLimitMax: number;
}

const parseInteger = (
  name: string,
  rawValue: string | undefined,
  defaultValue: number,
  minimum: number,
  maximum: number,
): number => {
  if (rawValue === undefined) {
    return defaultValue;
  }

  if (
    rawValue !== rawValue.trim() ||
    !INTEGER_PATTERN.test(rawValue) ||
    Number(rawValue) < minimum ||
    Number(rawValue) > maximum
  ) {
    throw new Error(
      `${name} must be a base-10 integer between ${minimum} and ${maximum}`,
    );
  }

  return Number(rawValue);
};

const parseNodeEnvironment = (value: string | undefined): NodeEnvironment => {
  const nodeEnvironment = value ?? 'development';

  switch (nodeEnvironment) {
    case 'development':
    case 'test':
    case 'production':
      return nodeEnvironment;
    default:
      throw new Error('NODE_ENV must be development, test, or production');
  }
};

const parseApiKey = (
  name: string,
  value: string | undefined,
): string | undefined => {
  if (
    value !== undefined &&
    (value.length === 0 || WHITESPACE_PATTERN.test(value))
  ) {
    throw new Error(`${name} must not be empty or contain whitespace`);
  }
  return value;
};

const parseModel = (
  name: string,
  value: string | undefined,
  defaultValue: string,
): string => {
  const model = value ?? defaultValue;
  if (model.length === 0 || WHITESPACE_PATTERN.test(model)) {
    throw new Error(`${name} must not be empty or contain whitespace`);
  }
  return model;
};

const parseBoolean = (
  name: string,
  value: string | undefined,
  defaultValue: boolean,
): boolean => {
  if (value === undefined) {
    return defaultValue;
  }
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  throw new Error(`${name} must be true or false`);
};

const parseAllowedOrigin = (value: string): string => {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error('CORS_ALLOWED_ORIGINS must contain valid HTTP origins');
  }

  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username !== '' ||
    url.password !== '' ||
    url.pathname !== '/' ||
    url.search !== '' ||
    url.hash !== ''
  ) {
    throw new Error('CORS_ALLOWED_ORIGINS must contain valid HTTP origins');
  }

  return url.origin;
};

const parseAllowedOrigins = (
  rawValue: string | undefined,
  nodeEnvironment: NodeEnvironment,
): readonly string[] => {
  if (rawValue === undefined) {
    if (nodeEnvironment === 'production') {
      throw new Error('CORS_ALLOWED_ORIGINS is required in production');
    }

    return Object.freeze([DEFAULT_ALLOWED_ORIGIN]);
  }

  const values = rawValue.split(',').map((value) => value.trim());

  if (values.some((value) => value.length === 0)) {
    throw new Error('CORS_ALLOWED_ORIGINS must contain valid HTTP origins');
  }

  return Object.freeze([...new Set(values.map(parseAllowedOrigin))]);
};

export const parseServerEnvironment = (
  source: ServerEnvironmentSource,
): ServerEnvironment => {
  const nodeEnvironment = parseNodeEnvironment(source.NODE_ENV);
  const port = parseInteger('PORT', source.PORT, DEFAULT_PORT, 1, 65_535);
  const openRouterModel = parseModel(
    'OPENROUTER_MODEL',
    source.OPENROUTER_MODEL,
    DEFAULT_OPENROUTER_MODEL,
  );
  if (
    openRouterModel !== 'openrouter/free' &&
    !openRouterModel.endsWith(':free')
  ) {
    throw new Error(
      'OPENROUTER_MODEL must use openrouter/free or a :free model',
    );
  }
  const openRouterEnabled = parseBoolean(
    'OPENROUTER_ENABLED',
    source.OPENROUTER_ENABLED,
    false,
  );
  const openRouterApiKey = parseApiKey(
    'OPENROUTER_API_KEY',
    source.OPENROUTER_API_KEY,
  );
  if (openRouterEnabled && openRouterApiKey === undefined) {
    throw new Error(
      'OPENROUTER_API_KEY is required when OPENROUTER_ENABLED is true',
    );
  }

  return Object.freeze({
    nodeEnvironment,
    port,
    groqApiKey: parseApiKey('GROQ_API_KEY', source.GROQ_API_KEY),
    groqModel: parseModel('GROQ_MODEL', source.GROQ_MODEL, DEFAULT_GROQ_MODEL),
    geminiApiKey: parseApiKey('GEMINI_API_KEY', source.GEMINI_API_KEY),
    geminiModel: parseModel(
      'GEMINI_MODEL',
      source.GEMINI_MODEL,
      DEFAULT_GEMINI_MODEL,
    ),
    openRouterApiKey,
    openRouterModel,
    openRouterEnabled,
    allowedOrigins: parseAllowedOrigins(
      source.CORS_ALLOWED_ORIGINS,
      nodeEnvironment,
    ),
    trustProxyHops: parseInteger(
      'TRUST_PROXY_HOPS',
      source.TRUST_PROXY_HOPS,
      0,
      0,
      10,
    ),
    requestBodyLimitBytes: parseInteger(
      'REQUEST_BODY_LIMIT_BYTES',
      source.REQUEST_BODY_LIMIT_BYTES,
      DEFAULT_REQUEST_BODY_LIMIT_BYTES,
      16 * 1024,
      1024 * 1024,
    ),
    rateLimitWindowMs: parseInteger(
      'RATE_LIMIT_WINDOW_MS',
      source.RATE_LIMIT_WINDOW_MS,
      DEFAULT_RATE_LIMIT_WINDOW_MS,
      1000,
      24 * 60 * 60 * 1000,
    ),
    analyzeRateLimitMax: parseInteger(
      'ANALYZE_RATE_LIMIT_MAX',
      source.ANALYZE_RATE_LIMIT_MAX,
      DEFAULT_ANALYZE_RATE_LIMIT_MAX,
      1,
      1000,
    ),
    clarifyRateLimitMax: parseInteger(
      'CLARIFY_RATE_LIMIT_MAX',
      source.CLARIFY_RATE_LIMIT_MAX,
      DEFAULT_CLARIFY_RATE_LIMIT_MAX,
      1,
      1000,
    ),
    interviewRateLimitMax: parseInteger(
      'INTERVIEW_RATE_LIMIT_MAX',
      source.INTERVIEW_RATE_LIMIT_MAX,
      DEFAULT_INTERVIEW_RATE_LIMIT_MAX,
      1,
      1000,
    ),
    negotiateRateLimitMax: parseInteger(
      'NEGOTIATE_RATE_LIMIT_MAX',
      source.NEGOTIATE_RATE_LIMIT_MAX,
      DEFAULT_NEGOTIATE_RATE_LIMIT_MAX,
      1,
      1000,
    ),
    readinessRateLimitMax: parseInteger(
      'READINESS_RATE_LIMIT_MAX',
      source.READINESS_RATE_LIMIT_MAX,
      DEFAULT_READINESS_RATE_LIMIT_MAX,
      1,
      1000,
    ),
  });
};

export const env = parseServerEnvironment(process.env);
