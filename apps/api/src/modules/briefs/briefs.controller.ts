import type { RequestHandler } from 'express';

import { analyzeRequestSchema } from '../../contracts/http/analyze.js';
import { clarifyRequestSchema } from '../../contracts/http/clarify.js';
import {
  interviewNextRequestSchema,
  interviewNextResponseSchema,
} from '../../contracts/http/interview.js';
import {
  scopeApprovalRequestSchema,
  scopeApprovalResponseSchema,
  scopeNegotiationRequestSchema,
  scopeNegotiationResponseSchema,
} from '../../contracts/http/scope-negotiation.js';
import {
  readinessApprovalRequestSchema,
  readinessApprovalResponseSchema,
  readinessRequestSchema,
  readinessResponseSchema,
} from '../../contracts/http/readiness.js';
import { RequestValidationError } from '../../middleware/api-error.middleware.js';
import { analyzeClientRequest } from './analysis.service.js';
import { clarifyBrief } from './clarification.service.js';
import {
  advanceInterview,
  InterviewTransitionError,
} from './interview.service.js';
import { generateScopeNegotiation } from './scope-negotiation-generation.service.js';
import { approveScopeProposal } from './scope-negotiation.service.js';
import { generateReadinessAssessment } from './readiness-generation.service.js';
import { approveReadinessAssessment } from './readiness.service.js';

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

export const advanceInterviewHandler: RequestHandler = async (
  request,
  response,
  next,
) => {
  const validationResult = interviewNextRequestSchema.safeParse(request.body);

  if (!validationResult.success) {
    const revisionConflict = validationResult.error.issues.some(
      (issue) =>
        issue.code === 'custom' && issue.path[0] === 'expectedRevision',
    );
    if (revisionConflict) {
      next(
        new InterviewTransitionError(
          'INTERVIEW_REVISION_CONFLICT',
          'The expected revision does not match the interview snapshot.',
        ),
      );
      return;
    }

    next(
      new RequestValidationError(
        validationDetails(validationResult.error.issues),
      ),
    );
    return;
  }

  try {
    const result = await advanceInterview(validationResult.data);
    response.status(200).json(interviewNextResponseSchema.parse(result));
  } catch (error) {
    next(error);
  }
};

export const negotiateScopeHandler: RequestHandler = async (
  request,
  response,
  next,
) => {
  const validationResult = scopeNegotiationRequestSchema.safeParse(
    request.body,
  );

  if (!validationResult.success) {
    next(
      new RequestValidationError(
        validationDetails(validationResult.error.issues),
      ),
    );
    return;
  }

  try {
    const negotiation = await generateScopeNegotiation(validationResult.data);
    response
      .status(200)
      .json(scopeNegotiationResponseSchema.parse(negotiation));
  } catch (error) {
    next(error);
  }
};

export const approveScopeHandler: RequestHandler = (
  request,
  response,
  next,
) => {
  const validationResult = scopeApprovalRequestSchema.safeParse(request.body);

  if (!validationResult.success) {
    next(
      new RequestValidationError(
        validationDetails(validationResult.error.issues),
      ),
    );
    return;
  }

  try {
    const result = approveScopeProposal(validationResult.data);
    response.status(200).json(scopeApprovalResponseSchema.parse(result));
  } catch (error) {
    next(error);
  }
};

export const assessReadinessHandler: RequestHandler = async (
  request,
  response,
  next,
) => {
  const validationResult = readinessRequestSchema.safeParse(request.body);

  if (!validationResult.success) {
    next(
      new RequestValidationError(
        validationDetails(validationResult.error.issues),
      ),
    );
    return;
  }

  try {
    const assessment = await generateReadinessAssessment(validationResult.data);
    response.status(200).json(readinessResponseSchema.parse(assessment));
  } catch (error) {
    next(error);
  }
};

export const approveReadinessHandler: RequestHandler = (
  request,
  response,
  next,
) => {
  const validationResult = readinessApprovalRequestSchema.safeParse(
    request.body,
  );

  if (!validationResult.success) {
    next(
      new RequestValidationError(
        validationDetails(validationResult.error.issues),
      ),
    );
    return;
  }

  try {
    const result = approveReadinessAssessment(validationResult.data);
    response.status(200).json(readinessApprovalResponseSchema.parse(result));
  } catch (error) {
    next(error);
  }
};
