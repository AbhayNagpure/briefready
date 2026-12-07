import type { RequestHandler } from 'express';

import { analyzeRequestSchema } from '../../contracts/http/analyze.js';
import { clarifyRequestSchema } from '../../contracts/http/clarify.js';
import { RequestValidationError } from '../../middleware/api-error.middleware.js';
import { analyzeClientRequest } from './analysis.service.js';
import { clarifyBrief } from './clarification.service.js';

const validationDetails = (
  issues: readonly { path: PropertyKey[]; message: string }[],
) =>
  issues.map((issue) => ({
    path: issue.path.map((segment) =>
      typeof segment === 'symbol' ? segment.toString() : segment,
    ),
    message: issue.message,
  }));

export const analyzeBriefHandler: RequestHandler = async (
  request,
  response,
  next,
) => {
  const validationResult = analyzeRequestSchema.safeParse(request.body);

  if (!validationResult.success) {
    next(
      new RequestValidationError(
        validationDetails(validationResult.error.issues),
      ),
    );
    return;
  }

  try {
    const analysis = await analyzeClientRequest(
      validationResult.data.request,
      validationResult.data.language,
    );
    response.status(200).json(analysis);
  } catch (error) {
    next(error);
  }
};

export const clarifyBriefHandler: RequestHandler = async (
  request,
  response,
  next,
) => {
  const validationResult = clarifyRequestSchema.safeParse(request.body);

  if (!validationResult.success) {
    next(
      new RequestValidationError(
        validationDetails(validationResult.error.issues),
      ),
    );
    return;
  }

  try {
    const result = await clarifyBrief(validationResult.data);
    response.status(200).json(result);
  } catch (error) {
    next(error);
  }
};
