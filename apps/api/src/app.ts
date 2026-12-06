import express from 'express';

import {
  apiErrorHandler,
  notFoundHandler,
} from './middleware/api-error.middleware.js';
import {
  analyzeBriefHandler,
  clarifyBriefHandler,
} from './modules/briefs/briefs.controller.js';

const app = express();

app.disable('x-powered-by');

app.get('/api/health', (_request, response) => {
  response.status(200).json({ status: 'ok' });
});

app.use(express.json({ limit: '160kb' }));
app.post('/api/briefs/analyze', analyzeBriefHandler);
app.post('/api/briefs/clarify', clarifyBriefHandler);

app.use('/api', notFoundHandler);
app.use(apiErrorHandler);

export default app;
