import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import type { AnalyzeResponse, ProjectBrief } from '../../../lib/briefs-api';
import { uiCopy } from '../../../lib/language';
import { OutputEditor, WorkspaceProgressIndicator } from './OutputEditor';

const emptyBrief = Object.fromEntries(
  [
    'projectName',
    'summary',
    'objectives',
    'targetAudience',
    'scope',
    'exclusions',
    'functionality',
    'design',
    'content',
    'responsibilities',
    'constraints',
    'timeline',
    'budget',
    'successCriteria',
  ].map((key) => [key, { status: 'missing', value: 'To be confirmed' }]),
) as ProjectBrief;

const sampleAnalysis: AnalyzeResponse = {
  language: 'english',
  originalRequest: 'Build a catalogue website.',
  brief: emptyBrief,
  requirements: [
    {
      id: 'req-1',
      category: 'functionality',
      label: 'Catalogue',
      status: 'confirmed',
      value: 'Build a catalogue website.',
      evidence: [
        {
          source: 'original_request',
          excerpt: 'Build a catalogue website.',
          startIndex: 0,
          endIndex: 26,
        },
      ],
    },
    {
      id: 'req-2',
      category: 'design',
      label: 'Design',
      status: 'missing',
      value: 'To be confirmed',
    },
  ],
  deliverables: [
    {
      id: 'del-1',
      name: 'Catalogue',
      description: 'Build a catalogue website.',
      requirementIds: ['req-1'],
    },
  ],
  clarificationQuestions: [
    {
      id: 'q-1',
      question: 'Which colors do you prefer?',
      whyItMatters: 'Sets the visual style.',
      priority: 'low',
      suggestedAnswers: [],
      requirementIds: ['req-2'],
    },
  ],
};

describe('WorkspaceProgressIndicator', () => {
  it.each(['english', 'hinglish'] as const)(
    'renders clickable stages with completed, current highlight, and pending states in %s',
    (language) => {
      const copy = uiCopy[language].workspace;
      const onSelectStage = vi.fn();
      const markup = renderToStaticMarkup(
        <WorkspaceProgressIndicator
          language={language}
          onSelectStage={onSelectStage}
          stages={[
            { id: 'review', status: 'completed' },
            { id: 'questions', status: 'current' },
            { id: 'scope', status: 'pending' },
            { id: 'readiness', status: 'pending' },
          ]}
        />,
      );

      expect(markup).toContain(
        `<nav class="mt-4" aria-label="${copy.progressLabel}">`,
      );
      expect(markup).toContain('grid-cols-4');
      expect(markup.match(/<button\b/g)).toHaveLength(4);
      expect(markup).toContain('workspace-stepper__button');
      expect(markup).toContain('focus-visible:ring-focus');
      expect(markup).toContain(copy.stages.review);
      expect(markup).toContain(copy.stages.questions);
      expect(markup).toContain(copy.stages.scope);
      expect(markup).toContain(copy.stages.readiness);

      expect(markup).toContain('data-stage="review" data-status="completed"');
      expect(markup).toContain('text-positive hover:bg-surface-subtle');
      expect(markup).toContain(
        'aria-current="step" data-stage="questions" data-status="current"',
      );
      expect(markup).toContain(
        'bg-accent-soft/75 text-accent hover:bg-accent-soft',
      );
      expect(markup).toContain('data-stage="scope" data-status="pending"');
      expect(markup).toContain('data-stage="readiness" data-status="pending"');

      expect(markup).toContain(`(${copy.stageStatus.completed})`);
      expect(markup).not.toContain(`(${copy.stageStatus.current})`);
      expect(markup).toContain(`(${copy.stageStatus.pending})`);
      expect(markup.match(/aria-current="step"/g)).toHaveLength(1);
    },
  );

  it('exposes aria-disabled on Answer questions when interview opening is busy', () => {
    const markup = renderToStaticMarkup(
      <WorkspaceProgressIndicator
        canOpenInterview={true}
        isBusy={true}
        language="english"
        onSelectStage={vi.fn()}
        stages={[
          { id: 'review', status: 'completed' },
          { id: 'questions', status: 'current' },
          { id: 'scope', status: 'pending' },
          { id: 'readiness', status: 'pending' },
        ]}
      />,
    );

    expect(markup).toContain('aria-disabled="true" data-stage="questions"');
  });
});

describe('OutputEditor header', () => {
  it('replaces the golden contextual button with the stepper while keeping copy button and tabs', () => {
    const markup = renderToStaticMarkup(
      <OutputEditor
        analysis={sampleAnalysis}
        clarificationError={null}
        draftSaveStatus="saved"
        editor={{
          briefValues: Object.fromEntries(
            Object.entries(sampleAnalysis.brief).map(([key, field]) => [
              key,
              field.value,
            ]),
          ) as Record<keyof ProjectBrief, string>,
          deliverables: sampleAnalysis.deliverables.map((item) => ({
            ...item,
            completed: false,
          })),
          isBriefFieldEdited: () => false,
          updateBriefField: vi.fn(),
        }}
        interviewSnapshot={{
          phase: 'complete',
          revision: 3,
          activeRequirementId: null,
          activeQuestionId: null,
          askedDecisions: [{ requirementId: 'req-2', askedAtRevision: 1 }],
          skippedDecisions: [
            {
              requirementId: 'req-2',
              askedAtRevision: 1,
              questionKey: 'which colors do you prefer',
            },
          ],
          answerHistory: [],
        }}
        isApplyingScope={false}
        isApprovingReadiness={false}
        isAssessingReadiness={false}
        isClarifying={false}
        isNegotiatingScope={false}
        language="english"
        onApproveScope={async () => true}
        onApproveReadiness={async () => true}
        onGenerateReadiness={async () => true}
        onGenerateScopeOptions={async () => true}
        onInterviewAccept={async () => true}
        onInterviewAnswer={async () => true}
        onInterviewFinish={async () => true}
        onResolveBlockingQuestion={async () => true}
        onInterviewResume={async () => true}
        onInterviewSkip={async () => true}
        onInterviewStart={async () => true}
        onUpdateReadinessCriterion={vi.fn()}
        readinessAssessment={null}
        readinessCriteria={[]}
        readinessError={null}
        hasReadinessEdits={false}
        scopeNegotiation={null}
        scopeDraft={null}
        scopeNegotiationError={null}
        onScopeDraftChange={vi.fn()}
      />,
    );

    const headerBeforeStepper = markup.split('<nav')[0] ?? '';

    expect(headerBeforeStepper).not.toContain(
      uiCopy.english.workspace.steps.scope.action,
    );
    expect(headerBeforeStepper).not.toContain('sticky top-16');
    expect(headerBeforeStepper).toContain(
      `aria-label="${uiCopy.english.output.copy}"`,
    );
    expect(markup).toContain('role="tablist"');
    expect(markup.match(/role="tab"/g)).toHaveLength(3);
    expect(markup).toContain('whitespace-nowrap');
    expect(markup).toContain('scroll-px-3');
    expect(markup).toContain('id="brief-tab"');
    expect(markup).toContain('id="scope-tab"');
    expect(markup).toContain('id="readiness-tab"');
    expect(markup).not.toContain('id="deliverables-tab"');
    expect(markup).not.toContain('id="questions-tab"');
    expect(markup).not.toContain(uiCopy.english.output.manualEditNotice(false));
    expect(markup).toContain('data-stage="questions" data-status="completed"');
    expect(markup).toContain('data-stage="scope" data-status="current"');
  });

  it.each(['english', 'hinglish'] as const)(
    'explains export-only manual brief edits with a path to resolve open questions in %s',
    (language) => {
      const copy = uiCopy[language].output;
      const markup = renderToStaticMarkup(
        <OutputEditor
          analysis={sampleAnalysis}
          clarificationError={null}
          draftSaveStatus="saved"
          editor={{
            briefValues: {
              ...(Object.fromEntries(
                Object.entries(sampleAnalysis.brief).map(([key, field]) => [
                  key,
                  field.value,
                ]),
              ) as Record<keyof ProjectBrief, string>),
              budget: '₹25,000',
            },
            deliverables: sampleAnalysis.deliverables.map((item) => ({
              ...item,
              completed: false,
            })),
            isBriefFieldEdited: (key) => key === 'budget',
            updateBriefField: vi.fn(),
          }}
          interviewSnapshot={null}
          isApplyingScope={false}
          isApprovingReadiness={false}
          isAssessingReadiness={false}
          isClarifying={false}
          isNegotiatingScope={false}
          language={language}
          onApproveScope={async () => true}
          onApproveReadiness={async () => true}
          onGenerateReadiness={async () => true}
          onGenerateScopeOptions={async () => true}
          onInterviewAccept={async () => true}
          onInterviewAnswer={async () => true}
          onInterviewFinish={async () => true}
          onResolveBlockingQuestion={async () => true}
          onInterviewResume={async () => true}
          onInterviewSkip={async () => true}
          onInterviewStart={async () => true}
          onUpdateReadinessCriterion={vi.fn()}
          readinessAssessment={null}
          readinessCriteria={[]}
          readinessError={null}
          hasReadinessEdits={false}
          scopeNegotiation={null}
          scopeDraft={null}
          scopeNegotiationError={null}
          onScopeDraftChange={vi.fn()}
        />,
      );

      expect(markup).toContain(copy.manualEditNotice(true));
      expect(markup).toContain(copy.answerQuestions());
    },
  );
});
