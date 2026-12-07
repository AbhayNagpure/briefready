import { config as loadEnvironment } from 'dotenv';
import { fileURLToPath } from 'node:url';

const environmentPath = fileURLToPath(
  new URL('../../../../.env', import.meta.url),
);

loadEnvironment({ path: environmentPath, quiet: true });

const DEFAULT_PORT = 3000;
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';
const DEFAULT_ALLOWED_ORIGIN = 'http://localhost:5173';
const DEFAULT_REQUEST_BODY_LIMIT_BYTES = 512 * 1024;
const DEFAULT_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_ANALYZE_RATE_LIMIT_MAX = 10;
const DEFAULT_CLARIFY_RATE_LIMIT_MAX = 20;
const INTEGER_PATTERN = /^(0|[1-9]\d*)$/;
const WHITESPACE_PATTERN = /\s/;

type NodeEnvironment = 'development' | 'test' | 'production';

interface ServerEnvironmentSource {
  readonly NODE_ENV?: string | undefined;
  readonly PORT?: string | undefined;
  readonly GROQ_API_KEY?: string | undefined;
  readonly GROQ_MODEL?: string | undefined;
  readonly CORS_ALLOWED_ORIGINS?: string | undefined;
  readonly TRUST_PROXY_HOPS?: string | undefined;
  readonly REQUEST_BODY_LIMIT_BYTES?: string | undefined;
  readonly RATE_LIMIT_WINDOW_MS?: string | undefined;
  readonly ANALYZE_RATE_LIMIT_MAX?: string | undefined;
  readonly CLARIFY_RATE_LIMIT_MAX?: string | undefined;
}

export interface ServerEnvironment {
  readonly nodeEnvironment: NodeEnvironment;
  readonly port: number;
  readonly groqApiKey: string | undefined;
  readonly groqModel: string;
  readonly allowedOrigins: readonly string[];
  readonly trustProxyHops: number;
  readonly requestBodyLimitBytes: number;
  readonly rateLimitWindowMs: number;
  readonly analyzeRateLimitMax: number;
  readonly clarifyRateLimitMax: number;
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
  const groqApiKey = source.GROQ_API_KEY;

  if (
    groqApiKey !== undefined &&
    (groqApiKey.length === 0 || WHITESPACE_PATTERN.test(groqApiKey))
  ) {
    throw new Error('GROQ_API_KEY must not be empty or contain whitespace');
  }

  const groqModel = source.GROQ_MODEL ?? DEFAULT_GROQ_MODEL;

  if (groqModel.length === 0 || WHITESPACE_PATTERN.test(groqModel)) {
    throw new Error('GROQ_MODEL must not be empty or contain whitespace');
  }

  return Object.freeze({
    nodeEnvironment,
    port,
    groqApiKey,
    groqModel,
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
  });
};

export const env = parseServerEnvironment(process.env);
