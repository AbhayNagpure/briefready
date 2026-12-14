import { describe, expect, it } from 'vitest';

import type { AnalyzeResponse } from '../../contracts/http/analyze.js';
import { TO_BE_CONFIRMED } from '../../contracts/http/common.js';
import type { Requirement } from '../../contracts/http/requirements.js';
import type { ScopeNegotiation } from '../../contracts/http/scope-negotiation.js';
import {
  approveScopeProposal,
  createScopeAnalysisFingerprint,
  detectScopeNegotiationFindings,
  reconcileApprovedScopeOverlay,
  StaleScopeProposalError,
} from './scope-negotiation.service.js';

const missingField = {
  status: 'missing' as const,
  value: TO_BE_CONFIRMED,
};

const originalEvidence = (excerpt: string, startIndex = 0) => ({
  source: 'original_request' as const,
  excerpt,
  startIndex,
  endIndex: startIndex + excerpt.length,
});

const baseAnalysis = (): AnalyzeResponse => ({
  language: 'english',
  originalRequest: 'Build a store with a catalogue.',
  brief: {
    projectName: missingField,
    summary: { status: 'confirmed', value: 'Build an online store.' },
    objectives: missingField,
    targetAudience: missingField,
    scope: { status: 'confirmed', value: 'Build a store.' },
    exclusions: missingField,
    functionality: {
      status: 'confirmed',
      value: 'Include a catalogue.',
    },
    design: missingField,
    content: missingField,
    responsibilities: missingField,
    constraints: missingField,
    timeline: missingField,
    budget: missingField,
    successCriteria: missingField,
  },
  requirements: [
    {
      id: 'requirement-1',
      category: 'scope',
      label: 'Store',
      status: 'confirmed',
      value: 'Build a store.',
      evidence: [originalEvidence('Build a store')],
    },
    {
      id: 'requirement-2',
      category: 'functionality',
      label: 'Catalogue',
      status: 'confirmed',
      value: 'Include a catalogue.',
      evidence: [originalEvidence('catalogue', 21)],
    },
  ],
  deliverables: [
    {
      id: 'deliverable-1',
      name: 'Store',
      description: 'Build a store.',
      requirementIds: ['requirement-1'],
    },
    {
      id: 'deliverable-2',
      name: 'Catalogue',
      description: 'Include a catalogue.',
      requirementIds: ['requirement-2'],
    },
  ],
  clarificationQuestions: [],
});

const negotiationFor = (analysis: AnalyzeResponse): ScopeNegotiation => ({
  analysisFingerprint: createScopeAnalysisFingerprint(analysis),
  findings: detectScopeNegotiationFindings(analysis),
  proposals: [
    {
      id: 'proposal-1',
      title: 'Smaller first scope',
      summary: 'Keep the store essential and defer the catalogue.',
      priorities: [
        { requirementId: 'requirement-1', priority: 'essential' },
        { requirementId: 'requirement-2', priority: 'deferred' },
      ],
      tradeoffs: [
        {
          benefit: 'Reduces the initial scope.',
          compromise: 'The catalogue remains outside the initial scope.',
        },
      ],
    },
  ],
});

describe('scope negotiation rule engine', () => {
  it('reports missing budget and deadline without calling them conflicts', () => {
    expect(detectScopeNegotiationFindings(baseAnalysis())).toEqual([
      {
        id: 'missing-budget',
        type: 'missing_information',
        field: 'budget',
        status: 'missing',
      },
      {
        id: 'missing-deadline',
        type: 'missing_information',
        field: 'deadline',
        status: 'missing',
      },
    ]);
  });

  it('surfaces an explicitly evidenced constraint conflict separately', () => {
    const analysis = baseAnalysis();
    const budgetRequirement: Requirement = {
      id: 'requirement-3',
      category: 'budget',
      label: 'Budget',
      status: 'unclear',
      value: 'The request gives two different budget limits.',
      evidence: [
        originalEvidence('Budget is 10,000.'),
        originalEvidence('Budget can be 20,000.', 20),
      ],
    };
    analysis.requirements.push(budgetRequirement);
    analysis.brief.budget = {
      status: 'unclear',
      value:
        'Needs an answer:\n- The request gives two different budget limits.\n\nStill open: To be confirmed',
    };

    expect(detectScopeNegotiationFindings(analysis)).toEqual([
      {
        id: 'conflict-requirement-3',
        type: 'potential_conflict',
        drivers: ['scope', 'budget'],
        summary: 'The request gives two different budget limits.',
        requirementIds: ['requirement-3'],
      },
      {
        id: 'missing-deadline',
        type: 'missing_information',
        field: 'deadline',
        status: 'missing',
      },
    ]);
  });

  it('keeps a single ambiguous constraint as missing information', () => {
    const analysis = baseAnalysis();
    analysis.requirements.push({
      id: 'requirement-3',
      category: 'budget',
      label: 'Budget',
      status: 'unclear',
      value: 'The budget is flexible.',
      evidence: [originalEvidence('The budget is flexible.')],
    });
    analysis.brief.budget = {
      status: 'unclear',
      value:
        'Needs an answer:\n- The budget is flexible.\n\nStill open: To be confirmed',
    };

    expect(detectScopeNegotiationFindings(analysis)[0]).toEqual({
      id: 'missing-budget',
      type: 'missing_information',
      field: 'budget',
      status: 'unclear',
    });
  });

  it('applies an approved overlay without changing requirements or evidence', () => {
    const analysis = baseAnalysis();
    analysis.brief.exclusions = {
      status: 'confirmed',
      value: 'A mobile app is excluded.',
    };
    const originalRequirements = structuredClone(analysis.requirements);
    const originalDeliverables = structuredClone(analysis.deliverables);
    const originalExclusions = structuredClone(analysis.brief.exclusions);
    const negotiation = negotiationFor(analysis);

    const result = approveScopeProposal({
      analysis,
      negotiation,
      action: { type: 'approve', proposalId: 'proposal-1' },
    });

    expect(result.analysis.requirements).toEqual(originalRequirements);
    expect(result.analysis.deliverables).toEqual(originalDeliverables);
    expect(result.analysis.brief.exclusions).toEqual(originalExclusions);
    expect(result.analysis.brief.scope.value).toContain('Essential:');
    expect(result.analysis.brief.scope.value).toContain('Deferred:');
    expect(result.analysis.scopeOverlay).toEqual({
      proposalId: 'proposal-1',
      proposalTitle: 'Smaller first scope',
      analysisFingerprint: createScopeAnalysisFingerprint(result.analysis),
      priorities: negotiation.proposals[0]?.priorities,
    });
  });

  it('keeps constraints, responsibilities and exclusions outside the approved scope overlay', () => {
    const analysis = baseAnalysis();
    analysis.brief = {
      ...analysis.brief,
      exclusions: {
        status: 'confirmed',
        value: 'A mobile app is excluded.',
      },
      responsibilities: {
        status: 'confirmed',
        value: 'The client supplies approved copy.',
      },
      constraints: {
        status: 'confirmed',
        value: 'Use the existing platform.',
      },
    };
    analysis.requirements.push(
      {
        id: 'requirement-responsibility',
        category: 'responsibilities',
        label: 'Client copy',
        status: 'confirmed',
        value: 'The client supplies approved copy.',
        evidence: [originalEvidence('client supplies approved copy')],
      },
      {
        id: 'requirement-constraint',
        category: 'constraints',
        label: 'Platform',
        status: 'confirmed',
        value: 'Use the existing platform.',
        evidence: [originalEvidence('existing platform')],
      },
      {
        id: 'requirement-exclusion',
        category: 'functionality',
        label: 'Mobile app exclusion',
        status: 'confirmed',
        value: 'A mobile app is excluded.',
        evidence: [originalEvidence('mobile app is excluded')],
      },
    );
    analysis.deliverables.push(
      {
        id: 'deliverable-responsibility',
        name: 'Client copy',
        description: 'The client supplies approved copy.',
        requirementIds: ['requirement-responsibility'],
      },
      {
        id: 'deliverable-constraint',
        name: 'Existing platform',
        description: 'Use the existing platform.',
        requirementIds: ['requirement-constraint'],
      },
      {
        id: 'deliverable-exclusion',
        name: 'Mobile app',
        description: 'A mobile app is excluded.',
        requirementIds: ['requirement-exclusion'],
      },
    );
    const originalRequirements = structuredClone(analysis.requirements);
    const originalDeliverables = structuredClone(analysis.deliverables);
    const negotiation = negotiationFor(analysis);

    const result = approveScopeProposal({
      analysis,
      negotiation,
      action: { type: 'approve', proposalId: 'proposal-1' },
    });

    expect(result.analysis.requirements).toEqual(originalRequirements);
    expect(result.analysis.deliverables).toEqual(originalDeliverables);
    expect(result.analysis.brief.responsibilities).toEqual(
      analysis.brief.responsibilities,
    );
    expect(result.analysis.brief.constraints).toEqual(
      analysis.brief.constraints,
    );
    expect(result.analysis.brief.exclusions).toEqual(analysis.brief.exclusions);
    expect(result.analysis.scopeOverlay?.priorities).toEqual(
      negotiation.proposals[0]?.priorities,
    );
  });

  it('applies user-customized priorities without changing canonical scope data', () => {
    const analysis = baseAnalysis();
    const negotiation = negotiationFor(analysis);
    negotiation.proposals[0]!.priorities = [
      { requirementId: 'requirement-1', priority: 'essential' },
      { requirementId: 'requirement-2', priority: 'optional' },
    ];
    const originalRequirements = structuredClone(analysis.requirements);
    const canonicalEvidence = structuredClone(
      analysis.requirements.flatMap((requirement) =>
        requirement.status === 'missing' ? [] : requirement.evidence,
      ),
    );

    const result = approveScopeProposal({
      analysis,
      negotiation,
      action: { type: 'approve', proposalId: 'proposal-1' },
    });

    expect(result.analysis.scopeOverlay?.priorities).toEqual(
      negotiation.proposals[0]?.priorities,
    );
    expect(result.analysis.requirements).toEqual(originalRequirements);
    expect(
      result.analysis.requirements.flatMap((requirement) =>
        requirement.status === 'missing' ? [] : requirement.evidence,
      ),
    ).toEqual(canonicalEvidence);
  });

  it('invalidates approved priorities when a relevant constraint changes', () => {
    const analysis = baseAnalysis();
    const approved = approveScopeProposal({
      analysis,
      negotiation: negotiationFor(analysis),
      action: { type: 'approve', proposalId: 'proposal-1' },
    }).analysis;
    const clarified: AnalyzeResponse = {
      ...analysis,
      brief: {
        ...analysis.brief,
        budget: { status: 'confirmed', value: 'The budget is fixed.' },
      },
    };

    const reconciled = reconcileApprovedScopeOverlay(approved, clarified);

    expect(reconciled.scopeOverlay).toBeUndefined();
    expect(reconciled.deliverables.map(({ id }) => id)).toEqual([
      'deliverable-1',
      'deliverable-2',
    ]);
  });

  it('keeps approved priorities when the negotiation basis is unchanged', () => {
    const analysis = baseAnalysis();
    const approved = approveScopeProposal({
      analysis,
      negotiation: negotiationFor(analysis),
      action: { type: 'approve', proposalId: 'proposal-1' },
    }).analysis;

    const reconciled = reconcileApprovedScopeOverlay(
      approved,
      structuredClone(analysis),
    );

    expect(reconciled.scopeOverlay?.priorities).toEqual(
      approved.scopeOverlay?.priorities,
    );
  });

  it('removes an approved overlay when clarification changes the prioritizable scope', () => {
    const analysis = baseAnalysis();
    const approved = approveScopeProposal({
      analysis,
      negotiation: negotiationFor(analysis),
      action: { type: 'approve', proposalId: 'proposal-1' },
    }).analysis;
    const clarified: AnalyzeResponse = {
      ...analysis,
      requirements: [
        ...analysis.requirements,
        {
          id: 'requirement-3',
          category: 'functionality',
          label: 'Search',
          status: 'confirmed',
          value: 'Include catalogue search.',
          evidence: [originalEvidence('catalogue', 21)],
        },
      ],
      deliverables: [
        ...analysis.deliverables,
        {
          id: 'deliverable-3',
          name: 'Search',
          description: 'Include catalogue search.',
          requirementIds: ['requirement-3'],
        },
      ],
    };

    expect(
      reconcileApprovedScopeOverlay(approved, clarified).scopeOverlay,
    ).toBe(undefined);
  });

  it('rejects a stale proposal after a relevant requirement changes', () => {
    const analysis = baseAnalysis();
    const negotiation = negotiationFor(analysis);
    const changedAnalysis: AnalyzeResponse = {
      ...analysis,
      requirements: analysis.requirements.map((requirement): Requirement =>
        requirement.id === 'requirement-2' && requirement.status !== 'missing'
          ? { ...requirement, value: 'Include a searchable catalogue.' }
          : requirement,
      ),
    };

    expect(() =>
      approveScopeProposal({
        analysis: changedAnalysis,
        negotiation,
        action: { type: 'approve', proposalId: 'proposal-1' },
      }),
    ).toThrow(StaleScopeProposalError);
  });

  it('rejects a stale proposal after a relevant constraint changes', () => {
    const analysis = baseAnalysis();
    const negotiation = negotiationFor(analysis);
    const changedAnalysis: AnalyzeResponse = {
      ...analysis,
      brief: {
        ...analysis.brief,
        budget: { status: 'confirmed', value: 'Budget is fixed.' },
      },
    };

    expect(() =>
      approveScopeProposal({
        analysis: changedAnalysis,
        negotiation,
        action: { type: 'approve', proposalId: 'proposal-1' },
      }),
    ).toThrow(StaleScopeProposalError);
  });

  it('does not make a proposal stale after an unrelated audience change', () => {
    const analysis = baseAnalysis();
    const negotiation = negotiationFor(analysis);
    const changedAnalysis: AnalyzeResponse = {
      ...analysis,
      brief: {
        ...analysis.brief,
        targetAudience: {
          status: 'confirmed',
          value: 'Existing customers.',
        },
      },
    };

    expect(
      approveScopeProposal({
        analysis: changedAnalysis,
        negotiation,
        action: { type: 'approve', proposalId: 'proposal-1' },
      }).analysis.scopeOverlay,
    ).toBeDefined();
  });
});
