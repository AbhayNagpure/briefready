import { createHash } from 'node:crypto';

import {
  analyzeResponseSchema,
  type AnalyzeResponse,
} from '../../contracts/http/analyze.js';
import {
  approvedScopeOverlaySchema,
  briefFieldSchema,
  type ApprovedScopeOverlay,
} from '../../contracts/http/brief.js';
import { TO_BE_CONFIRMED } from '../../contracts/http/common.js';
import type {
  Requirement,
  RequirementCategory,
} from '../../contracts/http/requirements.js';
import {
  scopeApprovalRequestSchema,
  scopeApprovalResponseSchema,
  scopeNegotiationFindingSchema,
  type ScopeApprovalRequest,
  type ScopeApprovalResponse,
  type ScopeConflictDriver,
  type ScopeNegotiationFinding,
} from '../../contracts/http/scope-negotiation.js';
import { removeApprovedReadiness } from './readiness.service.js';

const relevantConstraintCategories = new Set<RequirementCategory>([
  'scope',
  'budget',
  'timeline',
  'constraints',
  'technical',
]);

const conflictDriversByCategory: Partial<
  Record<RequirementCategory, readonly ScopeConflictDriver[]>
> = {
  scope: ['scope', 'constraint'],
  budget: ['scope', 'budget'],
  timeline: ['scope', 'deadline'],
  constraints: ['scope', 'constraint'],
  technical: ['scope', 'constraint'],
};

const presentedScopeCategories = new Set<RequirementCategory>([
  'project_overview',
  'scope',
  'functionality',
  'design',
  'technical',
]);

const priorityLabels = {
  english: {
    essential: 'Essential',
    optional: 'Optional',
    deferred: 'Deferred',
    open: 'Open decisions',
  },
  hinglish: {
    essential: 'Zaroori',
    optional: 'Optional',
    deferred: 'Baad mein',
    open: 'Open decisions',
  },
} as const;

export class StaleScopeProposalError extends Error {
  readonly code = 'STALE_SCOPE_PROPOSAL';

  constructor() {
    super('The project changed after these scope options were created.');
    this.name = 'StaleScopeProposalError';
  }
}

const negotiableRequirementIds = (analysis: AnalyzeResponse): Set<string> =>
  new Set(
    analysis.deliverables.flatMap(({ requirementIds }) => requirementIds),
  );

const relevantRequirements = (analysis: AnalyzeResponse): Requirement[] => {
  const negotiableIds = negotiableRequirementIds(analysis);

  return analysis.requirements
    .filter(
      ({ id, category }) =>
        negotiableIds.has(id) || relevantConstraintCategories.has(category),
    )
    .sort((left, right) => left.id.localeCompare(right.id));
};

const requirementFingerprintValue = (requirement: Requirement) => {
  const evidence =
    requirement.status === 'missing'
      ? []
      : requirement.evidence
          .map((item) => ({ ...item }))
          .sort((left, right) =>
            JSON.stringify(left).localeCompare(JSON.stringify(right)),
          );

  return {
    id: requirement.id,
    category: requirement.category,
    status: requirement.status,
    value: requirement.value,
    evidence,
  };
};

const fingerprint = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

export const createScopeAnalysisFingerprint = (
  analysis: AnalyzeResponse,
): string => {
  const payload = {
    originalRequest: analysis.originalRequest,
    requirements: relevantRequirements(analysis).map(
      requirementFingerprintValue,
    ),
    deliverables: analysis.deliverables
      .map((deliverable) => ({
        id: deliverable.id,
        name: deliverable.name,
        description: deliverable.description,
        requirementIds: [...deliverable.requirementIds].sort(),
      }))
      .sort((left, right) => left.id.localeCompare(right.id)),
    constraints: {
      scope: analysis.brief.scope,
      exclusions: analysis.brief.exclusions,
      functionality: analysis.brief.functionality,
      design: analysis.brief.design,
      content: analysis.brief.content,
      responsibilities: analysis.brief.responsibilities,
      constraints: analysis.brief.constraints,
      budget: analysis.brief.budget,
      timeline: analysis.brief.timeline,
    },
  };

  return fingerprint(payload);
};

const scopeAgreementBasisFingerprint = (analysis: AnalyzeResponse): string =>
  fingerprint({
    originalRequest: analysis.originalRequest,
    requirements: relevantRequirements(analysis).map(
      requirementFingerprintValue,
    ),
    deliverables: analysis.deliverables
      .map((deliverable) => ({
        id: deliverable.id,
        name: deliverable.name,
        description: deliverable.description,
        requirementIds: [...deliverable.requirementIds].sort(),
      }))
      .sort((left, right) => left.id.localeCompare(right.id)),
    constraints: {
      exclusions: analysis.brief.exclusions,
      functionality: analysis.brief.functionality,
      design: analysis.brief.design,
      content: analysis.brief.content,
      responsibilities: analysis.brief.responsibilities,
      constraints: analysis.brief.constraints,
      budget: analysis.brief.budget,
      timeline: analysis.brief.timeline,
    },
  });

const hasMultipleEvidenceStatements = (requirement: Requirement): boolean =>
  requirement.status === 'unclear' &&
  new Set(requirement.evidence.map(({ excerpt }) => excerpt)).size > 1;

const potentialConflict = (
  requirement: Requirement,
): ScopeNegotiationFinding | undefined => {
  const drivers = conflictDriversByCategory[requirement.category];

  if (drivers === undefined || !hasMultipleEvidenceStatements(requirement)) {
    return undefined;
  }

  return scopeNegotiationFindingSchema.parse({
    id: `conflict-${requirement.id}`,
    type: 'potential_conflict',
    drivers,
    summary: requirement.value,
    requirementIds: [requirement.id],
  });
};

const missingConstraintFinding = (
  analysis: AnalyzeResponse,
  field: 'budget' | 'deadline',
): ScopeNegotiationFinding | undefined => {
  const briefField =
    field === 'budget' ? analysis.brief.budget : analysis.brief.timeline;

  if (briefField.status === 'confirmed') {
    return undefined;
  }

  return scopeNegotiationFindingSchema.parse({
    id: `missing-${field}`,
    type: 'missing_information',
    field,
    status: briefField.status,
  });
};

export const detectScopeNegotiationFindings = (
  analysis: AnalyzeResponse,
): ScopeNegotiationFinding[] => {
  const conflicts = analysis.requirements
    .map(potentialConflict)
    .filter(
      (finding): finding is ScopeNegotiationFinding => finding !== undefined,
    );
  const conflictCategories = new Set<RequirementCategory>();
  for (const finding of conflicts) {
    if (finding.type !== 'potential_conflict') {
      continue;
    }
    for (const requirementId of finding.requirementIds) {
      const requirement = analysis.requirements.find(
        ({ id }) => id === requirementId,
      );
      if (requirement !== undefined) {
        conflictCategories.add(requirement.category);
      }
    }
  }
  const missingInformation = [
    conflictCategories.has('budget')
      ? undefined
      : missingConstraintFinding(analysis, 'budget'),
    conflictCategories.has('timeline')
      ? undefined
      : missingConstraintFinding(analysis, 'deadline'),
  ].filter(
    (finding): finding is ScopeNegotiationFinding => finding !== undefined,
  );

  return [...conflicts, ...missingInformation];
};

const renderApprovedScope = (
  analysis: AnalyzeResponse,
  priorities: ApprovedScopeOverlay['priorities'],
) => {
  const labels = priorityLabels[analysis.language];
  const requirementsById = new Map(
    analysis.requirements.map((requirement) => [requirement.id, requirement]),
  );
  const sections = (['essential', 'optional', 'deferred'] as const).flatMap(
    (priority) => {
      const values = priorities.flatMap((assignment) => {
        const requirement = requirementsById.get(assignment.requirementId);
        return assignment.priority === priority &&
          requirement?.status === 'confirmed'
          ? [requirement.value]
          : [];
      });

      return values.length === 0
        ? []
        : [
            `${labels[priority]}:\n${values.map((value) => `- ${value}`).join('\n')}`,
          ];
    },
  );
  const unresolved = analysis.requirements.flatMap((requirement) => {
    if (
      requirement.status === 'confirmed' ||
      !presentedScopeCategories.has(requirement.category)
    ) {
      return [];
    }

    return [
      requirement.status === 'missing'
        ? requirement.label
        : `${requirement.label}: ${requirement.value}`,
    ];
  });

  if (unresolved.length === 0) {
    return briefFieldSchema.parse({
      status: 'confirmed',
      value: sections.join('\n\n'),
    });
  }

  return briefFieldSchema.parse({
    status: 'unclear',
    value: `${sections.join('\n\n')}\n\n${labels.open}:\n${unresolved
      .map((value) => `- ${value}`)
      .join('\n')}\n\n${TO_BE_CONFIRMED}`,
  });
};

const withScopeOverlay = (
  analysis: AnalyzeResponse,
  overlay: Omit<ApprovedScopeOverlay, 'analysisFingerprint'>,
): AnalyzeResponse => {
  const analysisWithoutReadiness = removeApprovedReadiness(analysis);
  const analysisWithPresentation: AnalyzeResponse = {
    ...analysisWithoutReadiness,
    brief: {
      ...analysisWithoutReadiness.brief,
      scope: renderApprovedScope(analysisWithoutReadiness, overlay.priorities),
    },
  };
  const scopeOverlay = approvedScopeOverlaySchema.parse({
    ...overlay,
    analysisFingerprint: createScopeAnalysisFingerprint(
      analysisWithPresentation,
    ),
  });

  return analyzeResponseSchema.parse({
    ...analysisWithPresentation,
    scopeOverlay,
  });
};

export const reconcileApprovedScopeOverlay = (
  previousAnalysis: AnalyzeResponse,
  updatedAnalysis: AnalyzeResponse,
): AnalyzeResponse => {
  const overlay = previousAnalysis.scopeOverlay;
  if (overlay === undefined) {
    return updatedAnalysis;
  }

  const updatedRequirementIds = negotiableRequirementIds(updatedAnalysis);
  const assignmentsStillComplete =
    overlay.priorities.length === updatedRequirementIds.size &&
    overlay.priorities.every(({ requirementId }) =>
      updatedRequirementIds.has(requirementId),
    );
  const agreementBasisIsUnchanged =
    scopeAgreementBasisFingerprint(previousAnalysis) ===
    scopeAgreementBasisFingerprint(updatedAnalysis);

  if (!assignmentsStillComplete || !agreementBasisIsUnchanged) {
    return updatedAnalysis;
  }

  return withScopeOverlay(updatedAnalysis, {
    proposalId: overlay.proposalId,
    proposalTitle: overlay.proposalTitle,
    priorities: overlay.priorities,
  });
};

export const approveScopeProposal = (
  input: ScopeApprovalRequest,
): ScopeApprovalResponse => {
  const request = scopeApprovalRequestSchema.parse(input);
  const currentFingerprint = createScopeAnalysisFingerprint(request.analysis);

  if (request.negotiation.analysisFingerprint !== currentFingerprint) {
    throw new StaleScopeProposalError();
  }

  const proposal = request.negotiation.proposals.find(
    ({ id }) => id === request.action.proposalId,
  );

  // The request schema guarantees that the selected proposal exists.
  if (proposal === undefined) {
    throw new TypeError('Approved scope proposal is missing');
  }

  const analysis = withScopeOverlay(request.analysis, {
    proposalId: proposal.id,
    proposalTitle: proposal.title,
    priorities: proposal.priorities,
  });

  return scopeApprovalResponseSchema.parse({ analysis });
};
