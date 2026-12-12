import { env } from '../../config/env.js';

export type ReadinessDiagnosticStage =
  | 'provider_completion'
  | 'structured_response_parsing'
  | 'response_schema_validation'
  | 'deliverable_coverage_validation'
  | 'requirement_reference_validation'
  | 'numeric_claim_validation'
  | 'readiness_assessment_validation';

type ReadinessDiagnosticValue =
  boolean | number | string | readonly string[] | undefined;

export const recordReadinessDiagnostic = (
  stage: ReadinessDiagnosticStage,
  outcome: 'passed' | 'failed',
  details: Readonly<Record<string, ReadinessDiagnosticValue>> = {},
): void => {
  if (env.nodeEnvironment !== 'development') {
    return;
  }

  const entry = { stage, outcome, ...details };
  if (outcome === 'failed') {
    console.warn('Readiness generation validation', entry);
    return;
  }

  console.info('Readiness generation validation', entry);
};
