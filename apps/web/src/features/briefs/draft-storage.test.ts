import { describe, expect, it, vi } from 'vitest';

import type { AnalyzeResponse } from '../../lib/briefs-api';
import { createEditableBriefValues } from './output-formatters';
import {
  clearProjectDraft,
  markScopeDraftAsSent,
  PROJECT_DRAFT_STORAGE_KEY,
  PROJECT_DRAFT_VERSION,
  readProjectDraft,
  saveProjectDraft,
  shouldWarnAboutUnsavedDraft,
  type ProjectDraft,
} from './draft-storage';

const missingField = {
  status: 'missing',
  value: 'To be confirmed',
} as const;

const request = 'Build a portfolio site.';
const analysis: AnalyzeResponse = {
  language: 'english',
  originalRequest: request,
  brief: {
    projectName: missingField,
    summary: { status: 'confirmed', value: request },
    objectives: missingField,
    targetAudience: missingField,
    scope: { status: 'confirmed', value: request },
    exclusions: missingField,
    functionality: missingField,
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
      id: 'requirement-scope',
      category: 'scope',
      label: 'Portfolio site',
      status: 'confirmed',
      value: request,
      evidence: [
        {
          source: 'original_request',
          excerpt: request,
          startIndex: 0,
          endIndex: request.length,
        },
      ],
    },
    {
      id: 'requirement-audience',
      category: 'target_audience',
      label: 'Target audience',
      status: 'missing',
      value: 'To be confirmed',
    },
  ],
  deliverables: [
    {
      id: 'deliverable-site',
      name: 'Portfolio site',
      description: request,
      requirementIds: ['requirement-scope'],
    },
  ],
  clarificationQuestions: [
    {
      id: 'question-audience',
      question: 'Who will use the site?',
      whyItMatters: 'This shapes the content and design.',
      suggestedAnswers: [],
      priority: 'high',
      requirementIds: ['requirement-audience'],
    },
  ],
};

const scopeNegotiation = {
  analysisFingerprint: '0'.repeat(64),
  findings: [
    {
      id: 'missing-budget',
      type: 'missing_information' as const,
      field: 'budget' as const,
      status: 'missing' as const,
    },
  ],
  proposals: [
    {
      id: 'proposal-core',
      title: 'Core launch',
      summary: 'Build the confirmed portfolio site first.',
      priorities: [
        {
          requirementId: 'requirement-scope',
          priority: 'essential' as const,
        },
      ],
      tradeoffs: [
        {
          benefit: 'Keeps the first release focused.',
          compromise: 'Other ideas remain open.',
        },
      ],
    },
  ],
};

const criterion = {
  id: 'criterion-site',
  deliverableId: 'deliverable-site',
  statement: 'The portfolio site opens and shows the agreed content.',
};

const readinessAssessment = {
  analysisFingerprint: '1'.repeat(64),
  status: 'blocked' as const,
  unresolvedDecisions: [
    {
      requirementId: 'requirement-audience',
      classification: 'blocking' as const,
    },
  ],
  acceptanceCriteria: [criterion],
  acceptanceCriteriaApproved: false,
};

const createDraft = (): ProjectDraft => ({
  version: PROJECT_DRAFT_VERSION,
  preferences: {
    language: 'hinglish',
    theme: 'light',
    requesterRole: 'client',
  },
  project: {
    request,
    analysis,
    answerHistory: [
      {
        id: 'answer-previous',
        questionId: 'question-previous',
        question: 'What should the project be called?',
        status: 'answered',
        answer: 'My Work',
      },
    ],
    interviewSnapshot: {
      phase: 'asking',
      revision: 1,
      activeRequirementId: 'requirement-audience',
      activeQuestionId: 'question-audience',
      askedDecisions: [
        { requirementId: 'requirement-audience', askedAtRevision: 1 },
      ],
      skippedDecisions: [],
      answerHistory: [
        {
          id: 'answer-previous',
          questionId: 'question-previous',
          question: 'What should the project be called?',
          status: 'answered',
          answer: 'My Work',
        },
      ],
    },
    editableAnalysis: {
      briefValues: {
        ...createEditableBriefValues(analysis.brief, analysis.language),
        summary: 'My manually edited summary.',
      },
      deliverables: [
        {
          ...analysis.deliverables[0]!,
          name: 'Edited portfolio site',
          completed: true,
        },
      ],
      questions: analysis.clarificationQuestions,
      editedBriefFields: ['summary'],
      editedDeliverableKeys: ['requirement-scope'],
      editedQuestionKeys: [],
    },
    scopeNegotiation,
    scopeDraft: {
      selectedProposalId: 'proposal-core',
      priorities: [
        { requirementId: 'requirement-scope', priority: 'optional' },
      ],
      status: 'awaiting',
    },
    readinessAssessment,
    readinessCriteria: [
      { ...criterion, statement: 'My edited completion check.' },
    ],
    editedReadinessCriterionIds: ['criterion-site'],
  },
});

const memoryStorage = () => {
  const values = new Map<string, string>();
  return {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => values.set(key, value)),
    removeItem: vi.fn((key: string) => values.delete(key)),
  };
};

describe('project draft storage', () => {
  it.each(['freelancer', 'client'] as const)(
    'preserves %s mode in existing version-one drafts',
    (requesterRole) => {
      const storage = memoryStorage();
      const draft = createDraft();
      draft.preferences.requesterRole = requesterRole;
      expect(saveProjectDraft(draft, storage)).toBe(true);
      expect(readProjectDraft(storage)?.preferences.requesterRole).toBe(
        requesterRole,
      );
      expect(readProjectDraft(storage)?.project).toEqual(draft.project);
    },
  );

  it('restores an unfinished request before analysis', () => {
    const storage = memoryStorage();
    const draft = createDraft();
    draft.project = {
      request: 'A request that is still being written',
      analysis: null,
      answerHistory: [],
      interviewSnapshot: null,
      editableAnalysis: null,
      scopeNegotiation: null,
      scopeDraft: null,
      readinessAssessment: null,
      readinessCriteria: [],
      editedReadinessCriterionIds: [],
    };

    expect(saveProjectDraft(draft, storage)).toBe(true);
    expect(readProjectDraft(storage)?.project.request).toBe(
      'A request that is still being written',
    );
  });

  it('restores the request, interview, edits, scope and readiness state', () => {
    const storage = memoryStorage();
    const draft = createDraft();

    expect(saveProjectDraft(draft, storage)).toBe(true);
    expect(readProjectDraft(storage)).toEqual(draft);

    const restored = readProjectDraft(storage);
    expect(restored?.project.interviewSnapshot?.answerHistory).toEqual(
      draft.project.answerHistory,
    );
    expect(restored?.project.editableAnalysis?.deliverables[0]?.completed).toBe(
      true,
    );
    expect(restored?.project.scopeDraft).toMatchObject({
      status: 'awaiting',
      priorities: [
        { requirementId: 'requirement-scope', priority: 'optional' },
      ],
    });
    expect(restored?.project.readinessCriteria[0]?.statement).toBe(
      'My edited completion check.',
    );
  });

  it('preserves a recorded scope agreement in the canonical analysis', () => {
    const storage = memoryStorage();
    const draft = createDraft();
    draft.project.analysis = {
      ...analysis,
      scopeOverlay: {
        proposalId: 'proposal-core',
        proposalTitle: 'Core launch',
        analysisFingerprint: '2'.repeat(64),
        priorities: [
          { requirementId: 'requirement-scope', priority: 'essential' },
        ],
      },
    };
    draft.project.scopeNegotiation = null;
    draft.project.scopeDraft = null;

    expect(saveProjectDraft(draft, storage)).toBe(true);
    expect(
      readProjectDraft(storage)?.project.analysis?.scopeOverlay?.proposalId,
    ).toBe('proposal-core');
  });

  it.each([
    ['corrupted JSON', '{broken'],
    ['an outdated version', JSON.stringify({ version: 0 })],
  ])('discards %s without throwing', (_label, savedValue) => {
    const storage = memoryStorage();
    storage.setItem(PROJECT_DRAFT_STORAGE_KEY, savedValue);

    expect(readProjectDraft(storage)).toBeNull();
    expect(storage.removeItem).toHaveBeenCalledWith(PROJECT_DRAFT_STORAGE_KEY);
  });

  it('clears the saved project after confirmation', () => {
    const storage = memoryStorage();
    expect(saveProjectDraft(createDraft(), storage)).toBe(true);

    expect(clearProjectDraft(storage)).toBe(true);
    expect(readProjectDraft(storage)).toBeNull();
  });

  it('handles unavailable browser storage without exposing project data', () => {
    const unavailableStorage = {
      getItem: vi.fn(() => {
        throw new DOMException('Blocked', 'SecurityError');
      }),
      setItem: vi.fn(() => {
        throw new DOMException('Blocked', 'SecurityError');
      }),
      removeItem: vi.fn(() => {
        throw new DOMException('Blocked', 'SecurityError');
      }),
    };

    expect(readProjectDraft(unavailableStorage)).toBeNull();
    expect(saveProjectDraft(createDraft(), unavailableStorage)).toBe(false);
    expect(clearProjectDraft(unavailableStorage)).toBe(false);
  });

  it('warns only while a draft is unsaved or persistence has failed', () => {
    expect(shouldWarnAboutUnsavedDraft('idle')).toBe(false);
    expect(shouldWarnAboutUnsavedDraft('saved')).toBe(false);
    expect(shouldWarnAboutUnsavedDraft('saving')).toBe(true);
    expect(shouldWarnAboutUnsavedDraft('error')).toBe(true);
  });

  it('marks a scope proposal as sent only through the explicit transition', () => {
    const draft = createDraft().project.scopeDraft;
    expect(draft).not.toBeNull();
    if (draft === null) {
      return;
    }

    expect(draft.status).toBe('awaiting');
    expect(markScopeDraftAsSent({ ...draft, status: 'draft' })).toEqual({
      ...draft,
      status: 'awaiting',
    });
  });

  it('rejects mismatched project state before writing it', () => {
    const storage = memoryStorage();
    const draft = createDraft();
    draft.project.request = 'A different request';

    expect(saveProjectDraft(draft, storage)).toBe(false);
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('rejects saving orphaned readiness criteria without a readiness assessment', () => {
    const storage = memoryStorage();
    const draft = createDraft();
    draft.project.readinessAssessment = null;

    expect(saveProjectDraft(draft, storage)).toBe(false);
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('clears stale persisted readiness criteria when a stored draft has no assessment', () => {
    const storage = memoryStorage();
    const legacyDraft = createDraft();
    legacyDraft.project.readinessAssessment = null;
    storage.setItem(PROJECT_DRAFT_STORAGE_KEY, JSON.stringify(legacyDraft));

    const restored = readProjectDraft(storage);
    expect(restored).not.toBeNull();
    expect(restored?.project.readinessAssessment).toBeNull();
    expect(restored?.project.readinessCriteria).toEqual([]);
    expect(restored?.project.editedReadinessCriterionIds).toEqual([]);
  });
});
