import type { RequestHandler } from 'express';

import { analyzeRequestSchema } from '../../contracts/http/analyze.js';
import { RequestValidationError } from '../../middleware/api-error.middleware.js';
import { analyzeClientRequest } from './analysis.service.js';

export const analyzeBriefHandler: RequestHandler = async (
  request,
  response,
  next,
) => {
  const validationResult = analyzeRequestSchema.safeParse(request.body);

  if (!validationResult.success) {
    const details = validationResult.error.issues.map((issue) => ({
      path: issue.path.map((segment) =>
        typeof segment === 'symbol' ? segment.toString() : segment,
      ),
      message: issue.message,
    }));

    next(new RequestValidationError(details));
    return;
  }

  try {
    const analysis = await analyzeClientRequest(validationResult.data.request);
    response.status(200).json(analysis);
  } catch (error) {
    next(error);
  }
};
