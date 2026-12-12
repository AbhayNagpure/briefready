import { env } from '../../config/env.js';

export type AdaptiveDiagnosticStage =
  | 'provider_completion'
  | 'structured_response_parsing'
  | 'response_schema_validation'
  | 'requirement_reference_validation'
  | 'evidence_validation'
  | 'adaptive_requirement_merge'
  | 'ineffective_response_validation'
  | 'fsm_transition_validation';

type AdaptiveDiagnosticValue =
  boolean | number | string | readonly string[] | undefined;

export const recordAdaptiveDiagnostic = (
  stage: AdaptiveDiagnosticStage,
  outcome: 'passed' | 'failed',
  details: Readonly<Record<string, AdaptiveDiagnosticValue>> = {},
): void => {
  if (env.nodeEnvironment !== 'development') {
    return;
  }

  const entry = { stage, outcome, ...details };
  if (outcome === 'failed') {
    console.warn('Adaptive interview validation', entry);
    return;
  }

  console.info('Adaptive interview validation', entry);
};
