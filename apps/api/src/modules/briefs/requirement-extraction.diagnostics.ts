import { env } from '../../config/env.js';

export type RequirementExtractionDiagnosticStage =
  | 'provider_completion'
  | 'structured_response_parsing'
  | 'response_schema_validation';

type RequirementExtractionDiagnosticValue =
  boolean | number | string | readonly string[] | undefined;

export const recordExtractionDiagnostic = (
  stage: RequirementExtractionDiagnosticStage,
  outcome: 'passed' | 'failed',
  details: Readonly<Record<string, RequirementExtractionDiagnosticValue>> = {},
): void => {
  if (env.nodeEnvironment === 'test') {
    return;
  }

  if (env.nodeEnvironment !== 'development' && outcome !== 'failed') {
    return;
  }

  const entry = { stage, outcome, ...details };
  if (outcome === 'failed') {
    console.warn('Requirement extraction validation', entry);
    return;
  }

  console.info('Requirement extraction validation', entry);
};
