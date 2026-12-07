import { describe, expect, it } from 'vitest';

import { parseServerEnvironment } from './env.js';

describe('parseServerEnvironment', () => {
  it('uses safe defaults and keeps the API key optional', () => {
    expect(parseServerEnvironment({})).toEqual({
      nodeEnvironment: 'development',
      port: 3000,
      groqApiKey: undefined,
      groqModel: 'openai/gpt-oss-120b',
      allowedOrigins: ['http://localhost:5173'],
      trustProxyHops: 0,
      requestBodyLimitBytes: 524_288,
      rateLimitWindowMs: 900_000,
      analyzeRateLimitMax: 10,
      clarifyRateLimitMax: 20,
    });
  });

  it('accepts supplied configuration without rewriting it', () => {
    expect(
      parseServerEnvironment({
        PORT: '4242',
        GROQ_API_KEY: 'gsk_synthetic_test_key',
        GROQ_MODEL: 'custom/model-name',
        CORS_ALLOWED_ORIGINS:
          'https://briefready.example, https://preview.example/',
        TRUST_PROXY_HOPS: '1',
        REQUEST_BODY_LIMIT_BYTES: '200000',
        RATE_LIMIT_WINDOW_MS: '60000',
        ANALYZE_RATE_LIMIT_MAX: '4',
        CLARIFY_RATE_LIMIT_MAX: '8',
      }),
    ).toEqual({
      nodeEnvironment: 'development',
      port: 4242,
      groqApiKey: 'gsk_synthetic_test_key',
      groqModel: 'custom/model-name',
      allowedOrigins: ['https://briefready.example', 'https://preview.example'],
      trustProxyHops: 1,
      requestBodyLimitBytes: 200_000,
      rateLimitWindowMs: 60_000,
      analyzeRateLimitMax: 4,
      clarifyRateLimitMax: 8,
    });
  });

  it('requires an explicit frontend allowlist in production', () => {
    expect(() => parseServerEnvironment({ NODE_ENV: 'production' })).toThrow(
      'CORS_ALLOWED_ORIGINS is required in production',
    );
  });

  it('removes duplicate allowed origins', () => {
    expect(
      parseServerEnvironment({
        CORS_ALLOWED_ORIGINS:
          'https://briefready.example,https://briefready.example/',
      }).allowedOrigins,
    ).toEqual(['https://briefready.example']);
  });

  it.each([
    '',
    ' ',
    '*',
    'ftp://briefready.example',
    'https://briefready.example/path',
    'https://briefready.example?preview=true',
    'https://user:password@briefready.example',
    'https://briefready.example,',
  ])('rejects an invalid allowed origin list: %j', (CORS_ALLOWED_ORIGINS) => {
    expect(() => parseServerEnvironment({ CORS_ALLOWED_ORIGINS })).toThrow(
      'CORS_ALLOWED_ORIGINS must contain valid HTTP origins',
    );
  });

  it.each(['staging', 'prod', ' production'])(
    'rejects an invalid Node environment: %j',
    (NODE_ENV) => {
      expect(() => parseServerEnvironment({ NODE_ENV })).toThrow(
        'NODE_ENV must be development, test, or production',
      );
    },
  );

  it.each(['1', '65535'])('accepts the port boundary %s', (PORT) => {
    expect(parseServerEnvironment({ PORT }).port).toBe(Number(PORT));
  });

  it.each([
    '',
    '0',
    '65536',
    '-1',
    '+3000',
    '03000',
    '3000.0',
    '3e3',
    '0xBB8',
    ' 3000',
    '3000 ',
    '3000\n',
    '3000\t',
    '30 00',
  ])('rejects an invalid port value: %j', (PORT) => {
    expect(() => parseServerEnvironment({ PORT })).toThrow(
      'PORT must be a base-10 integer between 1 and 65535',
    );
  });

  it.each(['', ' ', ' key', 'key ', 'ke y', 'key\tvalue'])(
    'rejects an API key containing whitespace: %j',
    (GROQ_API_KEY) => {
      expect(() => parseServerEnvironment({ GROQ_API_KEY })).toThrow(
        'GROQ_API_KEY must not be empty or contain whitespace',
      );
    },
  );

  it.each(['', ' ', ' model', 'model ', 'model name', 'model\nname'])(
    'rejects a model containing whitespace: %j',
    (GROQ_MODEL) => {
      expect(() => parseServerEnvironment({ GROQ_MODEL })).toThrow(
        'GROQ_MODEL must not be empty or contain whitespace',
      );
    },
  );

  it.each([
    ['TRUST_PROXY_HOPS', { TRUST_PROXY_HOPS: '11' }],
    ['REQUEST_BODY_LIMIT_BYTES', { REQUEST_BODY_LIMIT_BYTES: '1000' }],
    ['RATE_LIMIT_WINDOW_MS', { RATE_LIMIT_WINDOW_MS: '999' }],
    ['ANALYZE_RATE_LIMIT_MAX', { ANALYZE_RATE_LIMIT_MAX: '0' }],
    ['CLARIFY_RATE_LIMIT_MAX', { CLARIFY_RATE_LIMIT_MAX: '1.5' }],
  ] as const)('rejects invalid %s configuration', (name, source) => {
    expect(() => parseServerEnvironment(source)).toThrow(
      `${name} must be a base-10 integer`,
    );
  });
});
