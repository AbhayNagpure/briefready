import { describe, expect, it } from 'vitest';

import type { AnalyzeResponse } from '../../contracts/http/analyze.js';
import { TO_BE_CONFIRMED } from '../../contracts/http/common.js';
import {
  readinessApprovalRequestSchema,
  readinessRequestSchema,
} from '../../contracts/http/readiness.js';
import {
  approveReadinessAssessment,
  buildReadinessAssessment,
  reconcileApprovedReadinessOverlay,
  StaleReadinessAssessmentError,
} from './readiness.service.js';

const missingField = {
  status: 'missing' as const,
  value: TO_BE_CONFIRMED,
};

const analysisFixture = (): AnalyzeResponse => ({
  language: 'english',
  originalRequest:
    'Build a portfolio website with a gallery. I will provide the photos.',
  brief: {
    projectName: missingField,
    summary: {
      status: 'confirmed',
      value: 'Build a portfolio website with a gallery.',
    },
    objectives: missingField,
    targetAudience: missingField,
    scope: {
      status: 'confirmed',
      value: 'Build a portfolio website with a gallery.',
    },
    exclusions: missingField,
    functionality: { status: 'confirmed', value: 'Include a gallery.' },
    design: {
      status: 'unclear',
      value: `The visual style is open.\n\n${TO_BE_CONFIRMED}`,
    },
    content: {
      status: 'confirmed',
      value: 'The client will provide the photos.',
    },
    responsibilities: {
      status: 'confirmed',
      value: 'The client will provide the photos.',
    },
    constraints: missingField,
    timeline: missingField,
    budget: missingField,
    successCriteria: missingField,
  },
  requirements: [
    {
      id: 'requirement-website',
      category: 'scope',
      label: 'Portfolio website',
      status: 'confirmed',
      value: 'Build a portfolio website.',
      evidence: [
        {
          source: 'original_request',
          excerpt: 'portfolio website',
          startIndex: 8,
          endIndex: 25,
        },
      ],
    },
    {
      id: 'requirement-gallery',
      category: 'functionality',
      label: 'Gallery',
      status: 'confirmed',
      value: 'Include a gallery.',
      evidence: [
        {
          source: 'original_request',
          excerpt: 'gallery',
          startIndex: 33,
          endIndex: 40,
        },
      ],
    },
    {
      id: 'requirement-style',
      category: 'design',
      label: 'Visual style',
      status: 'unclear',
      value: 'The visual style is not defined.',
      evidence: [
        {
          source: 'original_request',
          excerpt: 'portfolio website',
          startIndex: 8,
          endIndex: 25,
        },
      ],
    },
    {
      id: 'requirement-domain',
      category: 'technical',
      label: 'Domain setup',
      status: 'missing',
      value: TO_BE_CONFIRMED,
    },
  ],
  deliverables: [
    {
      id: 'deliverable-website',
      name: 'Portfolio website',
      description: 'Build a portfolio website.',
      requirementIds: ['requirement-website'],
    },
    {
      id: 'deliverable-gallery',
      name: 'Gallery',
      description: 'Include a gallery.',
      requirementIds: ['requirement-gallery'],
    },
  ],
  clarificationQuestions: [
    {
      id: 'question-style',
      question: 'What visual style do you want?',
      whyItMatters: 'It guides the design.',
      suggestedAnswers: [],
      priority: 'medium',
      requirementIds: ['requirement-style'],
    },
    {
      id: 'question-domain',
      question: 'Who will provide the domain?',
      whyItMatters: 'The domain is needed before launch.',
      suggestedAnswers: [],
      priority: 'high',
      requirementIds: ['requirement-domain'],
    },
  ],
  scopeOverlay: {
    proposalId: 'proposal-1',
    proposalTitle: 'Core website',
    analysisFingerprint: '0'.repeat(64),
    priorities: [
      { requirementId: 'requirement-website', priority: 'essential' },
      { requirementId: 'requirement-gallery', priority: 'deferred' },
    ],
  },
});

const criteria = [
  {
    id: 'acceptance-website-1',
    deliverableId: 'deliverable-website',
    statement: 'The portfolio website opens successfully.',
  },
];

describe('project readiness rule engine', () => {
  it('classifies blockers and excludes deferred deliverables from criteria', () => {
    const analysis = analysisFixture();
    const assessment = buildReadinessAssessment(analysis, criteria, false);

    expect(assessment).toMatchObject({
      status: 'blocked',
      acceptanceCriteriaApproved: false,
      acceptanceCriteria: criteria,
      unresolvedDecisions: [
        {
          requirementId: 'requirement-style',
          classification: 'non_blocking',
        },
        {
          requirementId: 'requirement-domain',
          classification: 'blocking',
        },
      ],
    });
    expect(
      readinessApprovalRequestSchema.safeParse({
        analysis,
        assessment,
        criteria: [
          ...criteria,
          {
            id: 'acceptance-gallery-1',
            deliverableId: 'deliverable-gallery',
            statement: 'The gallery displays photos.',
          },
        ],
        action: { type: 'approve' },
      }).success,
    ).toBe(false);
  });

  it('rejects mixed priorities backing one deliverable', () => {
    const analysis = analysisFixture();
    analysis.deliverables = [
      {
        id: 'deliverable-combined',
        name: 'Website and gallery',
        description: 'Build the website and gallery.',
        requirementIds: ['requirement-website', 'requirement-gallery'],
      },
    ];

    expect(readinessRequestSchema.safeParse({ analysis }).success).toBe(false);
  });

  it('stores edited approval separately and never overrides blockers', () => {
    const analysis = analysisFixture();
    const originalRequirements = structuredClone(analysis.requirements);
    const assessment = buildReadinessAssessment(analysis, criteria, false);
    const editedCriteria = [
      {
        ...criteria[0]!,
        statement: 'The portfolio website opens on a supported browser.',
      },
    ];

    const result = approveReadinessAssessment({
      analysis,
      assessment,
      criteria: editedCriteria,
      action: { type: 'approve' },
    });

    expect(result.assessment.status).toBe('blocked');
    expect(result.assessment.acceptanceCriteriaApproved).toBe(true);
    expect(result.analysis.readinessOverlay?.criteria).toEqual(editedCriteria);
    expect(result.analysis.requirements).toEqual(originalRequirements);
  });

  it('becomes ready only after approval when no blockers remain', () => {
    const analysis = analysisFixture();
    analysis.requirements = analysis.requirements.filter(
      ({ id }) => id !== 'requirement-domain',
    );
    analysis.clarificationQuestions = analysis.clarificationQuestions.filter(
      ({ id }) => id !== 'question-domain',
    );
    const assessment = buildReadinessAssessment(analysis, criteria, false);

    expect(assessment.status).toBe('needs_acceptance_review');
    expect(
      approveReadinessAssessment({
        analysis,
        assessment,
        criteria,
        action: { type: 'approve' },
      }).assessment.status,
    ).toBe('ready_to_start');
  });

  it('rejects stale approval and invalidates approval after relevant changes', () => {
    const analysis = analysisFixture();
    const assessment = buildReadinessAssessment(analysis, criteria, false);
    const approved = approveReadinessAssessment({
      analysis,
      assessment,
      criteria,
      action: { type: 'approve' },
    }).analysis;
    const changed = structuredClone(analysis);
    const website = changed.requirements.find(
      ({ id }) => id === 'requirement-website',
    );
    if (website?.status !== 'confirmed') {
      throw new Error('Fixture must include a confirmed website requirement');
    }
    website.value = 'Build a responsive portfolio website.';

    expect(() =>
      approveReadinessAssessment({
        analysis: changed,
        assessment,
        criteria,
        action: { type: 'approve' },
      }),
    ).toThrow(StaleReadinessAssessmentError);
    expect(
      reconcileApprovedReadinessOverlay(approved, changed).readinessOverlay,
    ).toBeUndefined();

    const changedScope = structuredClone(analysis);
    changedScope.scopeOverlay!.priorities[0]!.priority = 'optional';
    expect(
      reconcileApprovedReadinessOverlay(approved, changedScope)
        .readinessOverlay,
    ).toBeUndefined();

    const changedConstraint = structuredClone(analysis);
    changedConstraint.brief.budget = {
      status: 'confirmed',
      value: 'The budget is ₹50,000.',
    };
    expect(
      reconcileApprovedReadinessOverlay(approved, changedConstraint)
        .readinessOverlay,
    ).toBeUndefined();
  });

  it('rejects duplicate criterion IDs in edited approval data', () => {
    const analysis = analysisFixture();
    const assessment = buildReadinessAssessment(analysis, criteria, false);
    const duplicateCriteria = [criteria[0]!, { ...criteria[0]! }];

    expect(
      readinessApprovalRequestSchema.safeParse({
        analysis,
        assessment,
        criteria: duplicateCriteria,
        action: { type: 'approve' },
      }).success,
    ).toBe(false);
  });
});
