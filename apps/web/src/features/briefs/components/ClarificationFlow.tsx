import {
  AlertCircle,
  ArrowRight,
  Check,
  LoaderCircle,
  PencilLine,
} from 'lucide-react';
import { useState } from 'react';

import { Button } from '../../../components/ui/Button';
import { Textarea } from '../../../components/ui/Textarea';
import {
  MAX_CLIENT_ANSWER_LENGTH,
  type ClarificationQuestion,
  type InterviewSnapshot,
} from '../../../lib/briefs-api';
import { uiCopy, type ContentLanguage } from '../../../lib/language';

type ClarificationFlowProps = {
  error: string | null;
  isSubmitting: boolean;
  language: ContentLanguage;
  onAccept: () => Promise<boolean>;
  onAnswer: (answer: string) => Promise<boolean>;
  onClose: () => void;
  onFinish: () => Promise<boolean>;
  onResume: () => Promise<boolean>;
  onSkip: () => Promise<boolean>;
  onStart: () => Promise<boolean>;
  questions: ClarificationQuestion[];
  snapshot: InterviewSnapshot | null;
};

type AnswerMode = 'custom' | 'suggested';

const ErrorMessage = ({ message }: { message: string }) => (
  <div
    role="alert"
    className="mt-4 flex gap-3 border-l-2 border-negative bg-surface-subtle px-4 py-3 text-sm"
  >
    <AlertCircle
      aria-hidden="true"
      className="mt-0.5 size-4 shrink-0 text-negative"
    />
    <p>{message}</p>
  </div>
);

export function ClarificationFlow({
  error,
  isSubmitting,
  language,
  onAccept,
  onAnswer,
  onClose,
  onFinish,
  onResume,
  onSkip,
  onStart,
  questions,
  snapshot,
}: ClarificationFlowProps) {
  const copy = uiCopy[language].clarification;
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [answerModes, setAnswerModes] = useState<Record<string, AnswerMode>>(
    {},
  );
  const [customDrafts, setCustomDrafts] = useState<Record<string, string>>({});

  if (snapshot === null) {
    return (
      <section className="clarification-content" aria-live="polite">
        <div className="flex items-start justify-between gap-4">
          <h3 className="text-base font-medium">{copy.preparing}</h3>
          <button
            type="button"
            className="text-sm font-medium text-text-secondary hover:text-foreground"
            disabled={isSubmitting}
            onClick={onClose}
          >
            {copy.close}
          </button>
        </div>
        {error ? <ErrorMessage message={error} /> : null}
        <div className="mt-5 flex justify-end">
          <Button disabled={isSubmitting} onClick={() => void onStart()}>
            {isSubmitting ? (
              <LoaderCircle aria-hidden="true" className="animate-spin" />
            ) : null}
            {isSubmitting ? copy.preparing : copy.retry}
          </Button>
        </div>
      </section>
    );
  }

  if (snapshot.phase === 'reviewing') {
    return (
      <section
        className="clarification-content"
        aria-labelledby="interview-review-heading"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 id="interview-review-heading" className="text-base font-medium">
              {copy.review}
            </h3>
            <p className="mt-2 max-w-xl text-sm leading-6 text-text-secondary">
              {copy.reviewDescription}
            </p>
          </div>
          <button
            type="button"
            className="text-sm font-medium text-text-secondary hover:text-foreground"
            disabled={isSubmitting}
            onClick={onClose}
          >
            {copy.close}
          </button>
        </div>
        {error ? <ErrorMessage message={error} /> : null}
        <div className="mt-6 flex flex-col-reverse justify-end gap-3 sm:flex-row">
          {questions.length > 0 ? (
            <Button
              variant="secondary"
              disabled={isSubmitting}
              onClick={() => void onResume()}
            >
              {copy.resume}
            </Button>
          ) : null}
          <Button disabled={isSubmitting} onClick={onClose}>
            {copy.reviewUpdatedBrief}
          </Button>
          <Button
            variant="secondary"
            disabled={isSubmitting}
            onClick={async () => {
              if (await onAccept()) {
                onClose();
              }
            }}
          >
            {isSubmitting ? (
              <LoaderCircle aria-hidden="true" className="animate-spin" />
            ) : null}
            {copy.accept}
          </Button>
        </div>
      </section>
    );
  }

  if (snapshot.phase === 'complete') {
    return (
      <section className="clarification-content">
        <h3 className="text-base font-medium">{copy.complete}</h3>
        <div className="mt-5 flex justify-end">
          <Button onClick={onClose}>{copy.close}</Button>
        </div>
      </section>
    );
  }

  const currentQuestion = questions.find(
    ({ id }) => id === snapshot.activeQuestionId,
  );
  if (currentQuestion === undefined) {
    return (
      <section className="clarification-content">
        <ErrorMessage message={copy.questionUnavailable} />
        <div className="mt-5 flex justify-end">
          <Button variant="secondary" onClick={onClose}>
            {copy.close}
          </Button>
        </div>
      </section>
    );
  }

  const occurrenceKey = `${snapshot.revision}:${currentQuestion.id}`;
  const answerText = answerDrafts[occurrenceKey] ?? '';
  const isCustomAnswer = answerModes[occurrenceKey] === 'custom';
  const suggestedAnswers = currentQuestion.suggestedAnswers.slice(0, 3);
  const priorityLabel = {
    high: copy.high,
    medium: copy.medium,
    low: copy.low,
  }[currentQuestion.priority];

  const selectAnswer = (mode: AnswerMode, value: string) => {
    setAnswerModes((current) => ({ ...current, [occurrenceKey]: mode }));
    setAnswerDrafts((current) => ({ ...current, [occurrenceKey]: value }));
  };

  return (
    <section
      className="clarification-content"
      aria-labelledby="clarification-question-heading"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-text-muted">
            {copy.questionNumber(snapshot.askedDecisions.length)} ·{' '}
            {priorityLabel}
          </p>
          <h3
            id="clarification-question-heading"
            className="mt-2 max-w-xl break-words text-lg font-medium leading-7"
          >
            {currentQuestion.question}
          </h3>
        </div>
        <button
          type="button"
          className="text-sm font-medium text-text-secondary hover:text-foreground"
          disabled={isSubmitting}
          onClick={onClose}
        >
          {copy.close}
        </button>
      </div>

      <fieldset className="mt-6" disabled={isSubmitting}>
        <legend className="sr-only">{copy.choices}</legend>
        <div className="grid gap-2">
          {suggestedAnswers.map((option) => {
            const isSelected = !isCustomAnswer && answerText === option.label;
            return (
              <button
                key={option.label}
                type="button"
                className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                  isSelected
                    ? 'border-accent bg-accent-soft'
                    : 'border-border bg-background hover:border-border-strong hover:bg-surface-subtle'
                }`}
                aria-pressed={isSelected}
                onClick={() => selectAnswer('suggested', option.label)}
              >
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border ${
                    isSelected
                      ? 'border-accent bg-accent text-on-primary'
                      : 'border-border-strong text-transparent'
                  }`}
                >
                  <Check className="size-3" strokeWidth={2} />
                </span>
                <span className="min-w-0 break-words">
                  <span className="block font-medium text-foreground">
                    {option.label}
                  </span>
                  {option.tradeoff !== null ? (
                    <span className="mt-1 block text-xs leading-5 text-text-secondary">
                      {option.tradeoff}
                    </span>
                  ) : null}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            className={`flex items-center gap-3 rounded-lg border px-4 py-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
              isCustomAnswer
                ? 'border-accent bg-accent-soft'
                : 'border-border bg-background hover:border-border-strong hover:bg-surface-subtle'
            }`}
            aria-pressed={isCustomAnswer}
            onClick={() =>
              selectAnswer('custom', customDrafts[occurrenceKey] ?? '')
            }
          >
            <span
              aria-hidden="true"
              className={`flex size-5 shrink-0 items-center justify-center rounded-full border ${
                isCustomAnswer
                  ? 'border-accent bg-accent text-on-primary'
                  : 'border-border-strong text-text-secondary'
              }`}
            >
              <PencilLine className="size-3" strokeWidth={1.75} />
            </span>
            <span className="font-medium text-foreground">
              {copy.writeOwnAnswer}
            </span>
          </button>
        </div>
      </fieldset>

      {isCustomAnswer ? (
        <div className="mt-3">
          <label htmlFor="clarification-answer" className="sr-only">
            {copy.answer}
          </label>
          <Textarea
            id="clarification-answer"
            autoFocus
            maxLength={MAX_CLIENT_ANSWER_LENGTH}
            placeholder={copy.answerPlaceholder}
            textareaSize="compact"
            value={answerText}
            onChange={(event) => {
              const nextAnswer = event.target.value;
              setAnswerDrafts((current) => ({
                ...current,
                [occurrenceKey]: nextAnswer,
              }));
              setCustomDrafts((current) => ({
                ...current,
                [occurrenceKey]: nextAnswer,
              }));
            }}
          />
          <p className="mt-2 text-right text-xs tabular-nums text-text-muted">
            {answerText.length.toLocaleString()} /{' '}
            {MAX_CLIENT_ANSWER_LENGTH.toLocaleString()}
          </p>
        </div>
      ) : null}

      {error ? <ErrorMessage message={error} /> : null}

      <div className="mt-6 flex flex-col-reverse justify-between gap-3 sm:flex-row">
        <Button
          variant="secondary"
          disabled={isSubmitting}
          onClick={() => void onFinish()}
        >
          {copy.finish}
        </Button>
        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          <Button
            variant="secondary"
            disabled={isSubmitting}
            onClick={() => void onSkip()}
          >
            {copy.skip}
          </Button>
          <Button
            disabled={isSubmitting || answerText.trim().length === 0}
            onClick={() => void onAnswer(answerText)}
          >
            {isSubmitting ? (
              <LoaderCircle aria-hidden="true" className="animate-spin" />
            ) : null}
            {isSubmitting ? copy.updating : copy.next}
            {!isSubmitting ? <ArrowRight aria-hidden="true" /> : null}
          </Button>
        </div>
      </div>
    </section>
  );
}
