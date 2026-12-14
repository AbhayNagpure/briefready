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
  advanceInterviewHandler,
  analyzeBriefHandler,
  approveReadinessHandler,
  approveScopeHandler,
  assessReadinessHandler,
  clarifyBriefHandler,
  negotiateScopeHandler,
} from './modules/briefs/briefs.controller.js';

export const createApp = (configuration: ServerEnvironment = env) => {
  const app = express();
  const parseJsonBody = express.json({
    limit: configuration.requestBodyLimitBytes,
  });
  const analysisRateLimiter = createEndpointRateLimiter(
    'analysis',
    configuration.rateLimitWindowMs,
    configuration.analyzeRateLimitMax,
  );
  const clarificationRateLimiter = createEndpointRateLimiter(
    'clarification',
    configuration.rateLimitWindowMs,
    configuration.clarifyRateLimitMax,
  );
  const interviewRateLimiter = createEndpointRateLimiter(
    'interview',
    configuration.rateLimitWindowMs,
    configuration.interviewRateLimitMax,
  );
  const negotiationRateLimiter = createEndpointRateLimiter(
    'negotiation',
    configuration.rateLimitWindowMs,
    configuration.negotiateRateLimitMax,
  );
  const scopeApprovalRateLimiter = createEndpointRateLimiter(
    'negotiation',
    configuration.rateLimitWindowMs,
    configuration.negotiateRateLimitMax,
  );
  const readinessRateLimiter = createEndpointRateLimiter(
    'readiness',
    configuration.rateLimitWindowMs,
    configuration.readinessRateLimitMax,
  );
  const readinessApprovalRateLimiter = createEndpointRateLimiter(
    'readiness',
    configuration.rateLimitWindowMs,
    configuration.readinessRateLimitMax,
  );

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
    analysisRateLimiter,
    parseJsonBody,
    analyzeBriefHandler,
  );
  app.post(
    '/api/briefs/negotiate',
    negotiationRateLimiter,
    parseJsonBody,
    negotiateScopeHandler,
  );
  app.post(
    '/api/briefs/negotiate/apply',
    scopeApprovalRateLimiter,
    parseJsonBody,
    approveScopeHandler,
  );
  app.post(
    '/api/briefs/readiness',
    readinessRateLimiter,
    parseJsonBody,
    assessReadinessHandler,
  );
  app.post(
    '/api/briefs/readiness/approve',
    readinessApprovalRateLimiter,
    parseJsonBody,
    approveReadinessHandler,
  );
  app.post(
    '/api/briefs/clarify',
    clarificationRateLimiter,
    parseJsonBody,
    clarifyBriefHandler,
  );
  app.post(
    '/api/briefs/interview/next',
    interviewRateLimiter,
    parseJsonBody,
    advanceInterviewHandler,
  );

  app.use('/api', notFoundHandler);
  app.use(apiErrorHandler);

  return app;
};

const app = createApp();

export default app;
