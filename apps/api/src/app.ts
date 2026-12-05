import express from 'express';

import type { ApiErrorResponse } from './contracts/http/errors.js';

const app = express();

app.disable('x-powered-by');

app.get('/api/health', (_request, response) => {
  response.status(200).json({ status: 'ok' });
});

app.use('/api', (_request, response) => {
  const body = {
    error: {
      code: 'NOT_FOUND',
      message: 'The requested API route was not found.',
    },
  } satisfies ApiErrorResponse;

  response.status(404).json(body);
});

export default app;
