import { describe, expect, it } from 'vitest';

import type { EditableBriefValues } from './output-formatters';
import {
  reconcileDeliverables,
  reconcileBriefValues,
  reconcileQuestions,
} from './useEditableAnalysis';

const briefValues = (value: string): EditableBriefValues => ({
  projectName: value,
  summary: value,
  objectives: value,
  targetAudience: value,
  scope: value,
  exclusions: value,
  functionality: value,
  design: value,
  content: value,
  responsibilities: value,
  constraints: value,
  timeline: value,
  budget: value,
  successCriteria: value,
});

describe('editable analysis reconciliation', () => {
  it('preserves a manual brief edit while refreshing untouched fields', () => {
    const current = { ...briefValues('Old'), scope: 'Manual scope edit' };
    const incoming = briefValues('Clarified');

    expect(reconcileBriefValues(current, incoming, new Set(['scope']))).toEqual(
      {
        ...incoming,
        scope: 'Manual scope edit',
      },
    );
  });

  it('preserves edited checklist items even when clarification removes them', () => {
    const current = [
      {
        id: 'deliverable-1',
        name: 'Manually edited',
        description: 'Edited description',
        requirementIds: ['requirement-1'],
        completed: true,
      },
      {
        id: 'deliverable-2',
        name: 'Unedited',
        description: 'Original',
        requirementIds: ['requirement-2'],
        completed: false,
      },
    ];
    const incoming = [
      {
        id: 'deliverable-1',
        name: 'Refreshed',
        description: 'Refreshed',
        requirementIds: ['requirement-2'],
        completed: false,
      },
    ];

    expect(
      reconcileDeliverables(current, incoming, new Set(['requirement-1'])),
    ).toEqual([
      incoming[0],
      {
        ...current[0],
        id: 'preserved-deliverable-1-requirement-1',
      },
    ]);
  });

  it('keeps an edited question with its requirement when server IDs shift', () => {
    const current = [
      {
        id: 'question-2',
        question: 'Edited functionality question?',
        whyItMatters: 'It changes the work.',
        suggestedAnswers: [],
        priority: 'medium' as const,
        requirementIds: ['requirement-7'],
      },
    ];
    const incoming = [
      {
        id: 'question-1',
        question: 'What functionality is required?',
        whyItMatters: 'It changes the work.',
        suggestedAnswers: [],
        priority: 'high' as const,
        requirementIds: ['requirement-7'],
      },
    ];

    expect(
      reconcileQuestions(current, incoming, new Set(['requirement-7'])),
    ).toEqual([
      {
        ...incoming[0],
        question: 'Edited functionality question?',
        priority: 'medium',
      },
    ]);
  });

  it('preserves manual brief and checklist edits across an adaptive update', () => {
    const currentBrief = {
      ...briefValues('Before answer'),
      functionality: 'Manually refined feature list',
    };
    const incomingBrief = briefValues('Updated after answer');
    const currentDeliverables = [
      {
        id: 'deliverable-1',
        name: 'Edited work item',
        description: 'Keep these manual details',
        requirementIds: ['requirement-1'],
        completed: true,
      },
    ];
    const incomingDeliverables = [
      {
        id: 'deliverable-new',
        name: 'Generated work item',
        description: 'Generated details',
        requirementIds: ['requirement-1'],
        completed: false,
      },
    ];

    expect(
      reconcileBriefValues(
        currentBrief,
        incomingBrief,
        new Set(['functionality']),
      ).functionality,
    ).toBe('Manually refined feature list');
    expect(
      reconcileDeliverables(
        currentDeliverables,
        incomingDeliverables,
        new Set(['requirement-1']),
      ),
    ).toEqual([
      {
        ...incomingDeliverables[0],
        name: 'Edited work item',
        description: 'Keep these manual details',
        completed: true,
      },
    ]);
  });

  it('preserves manual edits and completion state when scope approval updates the analysis', () => {
    const currentBrief = {
      ...briefValues('Before approval'),
      scope: 'Manually organised scope',
    };
    const approvedBrief = {
      ...briefValues('After approval'),
      scope: 'Essential:\n- Portfolio website',
    };
    const currentDeliverables = [
      {
        id: 'deliverable-1',
        name: 'Edited website delivery',
        description: 'Keep this manual description',
        requirementIds: ['requirement-1'],
        completed: true,
      },
    ];
    const incomingDeliverables = [
      {
        id: 'deliverable-1',
        name: 'Portfolio website',
        description: 'Build a portfolio website',
        requirementIds: ['requirement-1'],
        completed: false,
      },
    ];

    expect(
      reconcileBriefValues(currentBrief, approvedBrief, new Set(['scope']))
        .scope,
    ).toBe('Manually organised scope');
    expect(
      reconcileDeliverables(
        currentDeliverables,
        incomingDeliverables,
        new Set(['requirement-1']),
      ),
    ).toEqual(currentDeliverables);
  });
});
