import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import type {
  ClarificationQuestion,
  InterviewSnapshot,
} from '../../../lib/briefs-api';
import { uiCopy } from '../../../lib/language';
import { ClarificationFlow } from './ClarificationFlow';

const question: ClarificationQuestion = {
  id: 'question-budget',
  question: 'What budget range works for this project?',
  whyItMatters: 'Guides feature priorities.',
  suggestedAnswers: [{ label: '₹30,000', tradeoff: 'Focused first release' }],
  priority: 'high',
  requirementIds: ['requirement-budget'],
};

const snapshot = (phase: InterviewSnapshot['phase']): InterviewSnapshot => ({
  phase,
  revision: 2,
  activeRequirementId: null,
  activeQuestionId: null,
  askedDecisions: [{ requirementId: 'requirement-budget', askedAtRevision: 1 }],
  skippedDecisions: [
    {
      requirementId: 'requirement-budget',
      askedAtRevision: 1,
      questionKey: 'what budget range works for this project',
    },
  ],
  answerHistory: [],
});

describe('ClarificationFlow', () => {
  it('makes Accept brief the primary CTA and keeps Review updated brief secondary during review', () => {
    const copy = uiCopy.english.clarification;
    const markup = renderToStaticMarkup(
      <ClarificationFlow
        error={null}
        isSubmitting={false}
        language="english"
        onAccept={vi.fn(async () => true)}
        onAnswer={vi.fn(async () => true)}
        onClose={vi.fn()}
        onFinish={vi.fn(async () => true)}
        onResume={vi.fn(async () => true)}
        onSkip={vi.fn(async () => true)}
        onStart={vi.fn(async () => true)}
        questions={[question]}
        snapshot={snapshot('reviewing')}
      />,
    );

    const reviewIndex = markup.indexOf(`>${copy.reviewUpdatedBrief}</button>`);
    const acceptIndex = markup.indexOf(`${copy.accept}</button>`);
    expect(reviewIndex).toBeGreaterThan(-1);
    expect(acceptIndex).toBeGreaterThan(reviewIndex);

    const reviewButton =
      markup.slice(0, reviewIndex).split('<button').pop() ?? '';
    const acceptButton =
      markup.slice(reviewIndex, acceptIndex).split('<button').pop() ?? '';

    expect(reviewButton).toContain('bg-surface text-foreground');
    expect(acceptButton).toContain('border-primary bg-primary text-on-primary');
  });

  it.each(['english', 'hinglish'] as const)(
    'allows resolving remaining blocking questions after interview completion in %s',
    (language) => {
      const copy = uiCopy[language].clarification;
      const markup = renderToStaticMarkup(
        <ClarificationFlow
          blockingQuestions={[question]}
          error={null}
          isSubmitting={false}
          language={language}
          onAccept={vi.fn(async () => true)}
          onAnswer={vi.fn(async () => true)}
          onClose={vi.fn()}
          onFinish={vi.fn(async () => true)}
          onResolveBlocker={vi.fn(async () => true)}
          onResume={vi.fn(async () => true)}
          onSkip={vi.fn(async () => true)}
          onStart={vi.fn(async () => true)}
          questions={[question]}
          snapshot={snapshot('complete')}
        />,
      );

      expect(markup).toContain(question.question);
      expect(markup).toContain(copy.blockerQuestionNumber(1, 1));
      expect(markup).toContain(copy.update);
      expect(markup).not.toContain(copy.complete);
    },
  );

  it('shows Brief accepted when completed without remaining blocking questions', () => {
    const markup = renderToStaticMarkup(
      <ClarificationFlow
        blockingQuestions={[]}
        error={null}
        isSubmitting={false}
        language="english"
        onAccept={vi.fn(async () => true)}
        onAnswer={vi.fn(async () => true)}
        onClose={vi.fn()}
        onFinish={vi.fn(async () => true)}
        onResolveBlocker={vi.fn(async () => true)}
        onResume={vi.fn(async () => true)}
        onSkip={vi.fn(async () => true)}
        onStart={vi.fn(async () => true)}
        questions={[]}
        snapshot={snapshot('complete')}
      />,
    );

    expect(markup).toContain(uiCopy.english.clarification.complete);
  });
});
