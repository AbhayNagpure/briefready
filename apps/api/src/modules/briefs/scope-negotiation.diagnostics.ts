import { env } from '../../config/env.js';

export type ScopeNegotiationDiagnosticStage =
  | 'provider_completion'
  | 'structured_response_parsing'
  | 'response_schema_validation'
  | 'conflict_reference_validation'
  | 'numeric_claim_validation'
  | 'scope_negotiation_validation';

type ScopeNegotiationDiagnosticValue =
  boolean | number | string | readonly string[] | undefined;

export const recordScopeNegotiationDiagnostic = (
  stage: ScopeNegotiationDiagnosticStage,
  outcome: 'passed' | 'failed',
  details: Readonly<Record<string, ScopeNegotiationDiagnosticValue>> = {},
): void => {
  if (env.nodeEnvironment === 'test') {
    return;
  }

  if (env.nodeEnvironment !== 'development' && outcome !== 'failed') {
    return;
  }

  const entry = { stage, outcome, ...details };
  if (outcome === 'failed') {
    console.warn('Scope negotiation validation', entry);
    return;
  }

  console.info('Scope negotiation validation', entry);
};
