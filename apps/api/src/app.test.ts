import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { apiErrorResponseSchema } from './contracts/http/errors.js';
import app from './app.js';

describe('API application', () => {
  let server: ReturnType<typeof app.listen>;
  let baseUrl: string;

  beforeAll(async () => {
    server = app.listen(0, '127.0.0.1');

    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });

    const address = server.address();

    if (address === null || typeof address === 'string') {
      throw new Error('Test server did not bind to a TCP port');
    }

    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }

          resolve();
        });
      }),
  );

  it('returns a successful JSON health response', async () => {
    const response = await fetch(`${baseUrl}/api/health`);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('x-powered-by')).toBeNull();
    await expect(response.json()).resolves.toEqual({ status: 'ok' });
  });

  it('returns the API error contract for an unknown API route', async () => {
    const response = await fetch(`${baseUrl}/api/does-not-exist`);
    const body: unknown = await response.json();

    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('x-powered-by')).toBeNull();
    expect(body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'The requested API route was not found.',
      },
    });
    expect(apiErrorResponseSchema.safeParse(body).success).toBe(true);
  });
});
