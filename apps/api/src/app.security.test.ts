import type { Server } from 'node:http';

import { describe, expect, it } from 'vitest';

import { createApp } from './app.js';
import { parseServerEnvironment } from './config/env.js';
import { apiErrorResponseSchema } from './contracts/http/errors.js';

const allowedOrigin = 'https://briefready.example';

const createTestConfiguration = (
  overrides: Parameters<typeof parseServerEnvironment>[0] = {},
) =>
  parseServerEnvironment({
    NODE_ENV: 'production',
    CORS_ALLOWED_ORIGINS: allowedOrigin,
    ...overrides,
  });

const closeServer = (server: Server) =>
  new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });

const withServer = async (
  configuration: ReturnType<typeof createTestConfiguration>,
  run: (baseUrl: string) => Promise<void>,
) => {
  const server = createApp(configuration).listen(0, '127.0.0.1');

  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const address = server.address();

  if (address === null || typeof address === 'string') {
    await closeServer(server);
    throw new Error('Test server did not bind to a TCP port');
  }

  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await closeServer(server);
  }
};

describe('API production security', () => {
  it('allows configured origins and handles their preflight requests', async () => {
    await withServer(createTestConfiguration(), async (baseUrl) => {
      const healthResponse = await fetch(`${baseUrl}/api/health`, {
        headers: { origin: allowedOrigin },
      });

      expect(healthResponse.status).toBe(200);
      expect(healthResponse.headers.get('access-control-allow-origin')).toBe(
        allowedOrigin,
      );
      expect(healthResponse.headers.get('vary')).toContain('Origin');

      const preflightResponse = await fetch(`${baseUrl}/api/briefs/analyze`, {
        method: 'OPTIONS',
        headers: {
          origin: allowedOrigin,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type',
        },
      });

      expect(preflightResponse.status).toBe(204);
      expect(preflightResponse.headers.get('access-control-allow-origin')).toBe(
        allowedOrigin,
      );
      expect(
        preflightResponse.headers.get('access-control-allow-methods'),
      ).toContain('POST');
    });
  });

  it('rejects browser requests from origins outside the allowlist', async () => {
    await withServer(createTestConfiguration(), async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/health`, {
        headers: { origin: 'https://untrusted.example' },
      });
      const body: unknown = await response.json();

      expect(response.status).toBe(403);
      expect(body).toEqual({
        error: {
          code: 'ORIGIN_NOT_ALLOWED',
          message: 'The request origin is not allowed.',
        },
      });
      expect(apiErrorResponseSchema.safeParse(body).success).toBe(true);
    });
  });

  it('sets security headers without exposing the Express implementation', async () => {
    await withServer(createTestConfiguration(), async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/health`);

      expect(response.status).toBe(200);
      expect(response.headers.get('strict-transport-security')).toContain(
        'max-age=',
      );
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(response.headers.get('x-frame-options')).toBe('SAMEORIGIN');
      expect(response.headers.get('x-powered-by')).toBeNull();
    });
  });

  it('rate limits analysis independently with a safe response', async () => {
    await withServer(
      createTestConfiguration({
        ANALYZE_RATE_LIMIT_MAX: '2',
        CLARIFY_RATE_LIMIT_MAX: '5',
      }),
      async (baseUrl) => {
        const sendInvalidAnalysis = () =>
          fetch(`${baseUrl}/api/briefs/analyze`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ request: '   ' }),
          });

        expect((await sendInvalidAnalysis()).status).toBe(400);
        expect((await sendInvalidAnalysis()).status).toBe(400);

        const limitedResponse = await sendInvalidAnalysis();
        const body: unknown = await limitedResponse.json();

        expect(limitedResponse.status).toBe(429);
        expect(limitedResponse.headers.get('retry-after')).not.toBeNull();
        expect(limitedResponse.headers.get('ratelimit')).not.toBeNull();
        expect(body).toEqual({
          error: {
            code: 'RATE_LIMITED',
            message:
              'Too many analysis requests. Please wait before trying again.',
          },
        });
        expect(apiErrorResponseSchema.safeParse(body).success).toBe(true);
      },
    );
  });

  it('applies a separate limit to clarification requests', async () => {
    await withServer(
      createTestConfiguration({
        ANALYZE_RATE_LIMIT_MAX: '5',
        CLARIFY_RATE_LIMIT_MAX: '1',
      }),
      async (baseUrl) => {
        const sendInvalidClarification = () =>
          fetch(`${baseUrl}/api/briefs/clarify`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({}),
          });

        expect((await sendInvalidClarification()).status).toBe(400);

        const limitedResponse = await sendInvalidClarification();
        const body: unknown = await limitedResponse.json();

        expect(limitedResponse.status).toBe(429);
        expect(body).toEqual({
          error: {
            code: 'RATE_LIMITED',
            message:
              'Too many clarification requests. Please wait before trying again.',
          },
        });
      },
    );
  });

  it('enforces independent quotas across interview, negotiation, and readiness endpoints', async () => {
    await withServer(
      createTestConfiguration({
        ANALYZE_RATE_LIMIT_MAX: '1',
        CLARIFY_RATE_LIMIT_MAX: '1',
        INTERVIEW_RATE_LIMIT_MAX: '2',
        NEGOTIATE_RATE_LIMIT_MAX: '1',
        READINESS_RATE_LIMIT_MAX: '1',
      }),
      async (baseUrl) => {
        const postEmpty = (path: string) =>
          fetch(`${baseUrl}${path}`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({}),
          });

        expect((await postEmpty('/api/briefs/analyze')).status).toBe(400);
        expect((await postEmpty('/api/briefs/analyze')).status).toBe(429);

        // Exhausting analysis must not block negotiation, interview, or readiness.
        expect((await postEmpty('/api/briefs/negotiate')).status).toBe(400);
        const negotiateLimited = await postEmpty('/api/briefs/negotiate');
        expect(negotiateLimited.status).toBe(429);
        expect(await negotiateLimited.json()).toEqual({
          error: {
            code: 'RATE_LIMITED',
            message:
              'Too many scope negotiation requests. Please wait before trying again.',
          },
        });

        expect((await postEmpty('/api/briefs/readiness')).status).toBe(400);
        const readinessLimited = await postEmpty('/api/briefs/readiness');
        expect(readinessLimited.status).toBe(429);
        expect(await readinessLimited.json()).toEqual({
          error: {
            code: 'RATE_LIMITED',
            message:
              'Too many readiness requests. Please wait before trying again.',
          },
        });

        expect((await postEmpty('/api/briefs/interview/next')).status).toBe(
          400,
        );
        expect((await postEmpty('/api/briefs/interview/next')).status).toBe(
          400,
        );
        const interviewLimited = await postEmpty('/api/briefs/interview/next');
        expect(interviewLimited.status).toBe(429);
        expect(await interviewLimited.json()).toEqual({
          error: {
            code: 'RATE_LIMITED',
            message:
              'Too many interview requests. Please wait before trying again.',
          },
        });
      },
    );
  });

  it('uses the configured trusted proxy hop when identifying clients', async () => {
    await withServer(
      createTestConfiguration({
        TRUST_PROXY_HOPS: '1',
        ANALYZE_RATE_LIMIT_MAX: '1',
      }),
      async (baseUrl) => {
        const sendFrom = (clientIp: string) =>
          fetch(`${baseUrl}/api/briefs/analyze`, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-forwarded-for': clientIp,
            },
            body: JSON.stringify({ request: '   ' }),
          });

        expect((await sendFrom('198.51.100.1')).status).toBe(400);
        expect((await sendFrom('198.51.100.2')).status).toBe(400);
        expect((await sendFrom('198.51.100.1')).status).toBe(429);
      },
    );
  });

  it('rejects request bodies above the configured limit', async () => {
    await withServer(
      createTestConfiguration({ REQUEST_BODY_LIMIT_BYTES: '16384' }),
      async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/briefs/analyze`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ request: 'x'.repeat(20_000) }),
        });
        const body: unknown = await response.json();

        expect(response.status).toBe(413);
        expect(body).toEqual({
          error: {
            code: 'BAD_REQUEST',
            message: 'The request body is too large.',
          },
        });
        expect(apiErrorResponseSchema.safeParse(body).success).toBe(true);
      },
    );
  });
});
