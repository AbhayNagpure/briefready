import express from 'express';

import { env, type ServerEnvironment } from './config/env.js';
import {
  apiErrorHandler,
  notFoundHandler,
} from './middleware/api-error.middleware.js';
import {
  createCorsMiddleware,
  createEndpointRateLimiter,
  createHttpSecurityMiddleware,
} from './middleware/security.middleware.js';
import {
  analyzeBriefHandler,
  clarifyBriefHandler,
} from './modules/briefs/briefs.controller.js';

export const createApp = (configuration: ServerEnvironment = env) => {
  const app = express();
  const parseJsonBody = express.json({
    limit: configuration.requestBodyLimitBytes,
  });

  app.disable('x-powered-by');
  app.set(
    'trust proxy',
    configuration.trustProxyHops === 0 ? false : configuration.trustProxyHops,
  );

  app.use(createHttpSecurityMiddleware(configuration.nodeEnvironment));
  app.use(createCorsMiddleware(configuration.allowedOrigins));

  app.get('/api/health', (_request, response) => {
    response.status(200).json({ status: 'ok' });
  });

  app.post(
    '/api/briefs/analyze',
    createEndpointRateLimiter(
      'analysis',
      configuration.rateLimitWindowMs,
      configuration.analyzeRateLimitMax,
    ),
    parseJsonBody,
    analyzeBriefHandler,
  );
  app.post(
    '/api/briefs/clarify',
    createEndpointRateLimiter(
      'clarification',
      configuration.rateLimitWindowMs,
      configuration.clarifyRateLimitMax,
    ),
    parseJsonBody,
    clarifyBriefHandler,
  );

  app.use('/api', notFoundHandler);
  app.use(apiErrorHandler);

  return app;
};

const app = createApp();

export default app;
