import {
  AlertCircle,
  ArrowLeft,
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
  type ClarificationAnswer,
  type ClarificationQuestion,
} from '../../../lib/briefs-api';
import { uiCopy, type ContentLanguage } from '../../../lib/language';

type ClarificationFlowProps = {
  error: string | null;
  isSubmitting: boolean;
  language: ContentLanguage;
  onClose: () => void;
  onSubmit: (answers: ClarificationAnswer[]) => Promise<boolean>;
  questions: ClarificationQuestion[];
};

type AnswerMode = 'custom' | 'suggested';

export function ClarificationFlow({
  error,
  isSubmitting,
  language,
  onClose,
  onSubmit,
  questions,
}: ClarificationFlowProps) {
  const copy = uiCopy[language].clarification;
  const priorityLabels = {
    high: copy.high,
    medium: copy.medium,
    low: copy.low,
  } as const;
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answerText, setAnswerText] = useState('');
  const [responses, setResponses] = useState<
    Record<string, ClarificationAnswer>
  >({});
  const [answerModes, setAnswerModes] = useState<Record<string, AnswerMode>>(
    {},
  );
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [customDrafts, setCustomDrafts] = useState<Record<string, string>>({});
  const [isReviewing, setIsReviewing] = useState(false);
  const [returnToReview, setReturnToReview] = useState(false);
  const currentQuestion = questions[currentIndex];

  if (currentQuestion === undefined) {
    return null;
  }

  const isCustomAnswer = answerModes[currentQuestion.id] === 'custom';
  const suggestedAnswers = currentQuestion.suggestedAnswers.slice(0, 3);

  const moveForward = (response: ClarificationAnswer) => {
    setResponses((current) => ({
      ...current,
      [response.questionId]: response,
    }));
    if (returnToReview || currentIndex === questions.length - 1) {
      setIsReviewing(true);
      setReturnToReview(false);
      return;
    }

    const nextIndex = currentIndex + 1;
    setCurrentIndex(nextIndex);
    const nextResponse = responses[questions[nextIndex]?.id ?? ''];
    setAnswerText(
      answerDrafts[questions[nextIndex]?.id ?? ''] ??
        (nextResponse?.status === 'answered' ? nextResponse.answer : ''),
    );
  };

  const editResponse = (index: number, returnAfterEdit = false) => {
    const question = questions[index];
    if (question === undefined) {
      return;
    }

    const response = responses[question.id];
    setCurrentIndex(index);
    setAnswerText(
      answerDrafts[question.id] ??
        (response?.status === 'answered' ? response.answer : ''),
    );
    setReturnToReview(returnAfterEdit);
    setIsReviewing(false);
  };

  const orderedResponses = questions.flatMap((question) => {
    const response = responses[question.id];
    return response === undefined ? [] : [response];
  });

  if (isReviewing) {
    return (
      <section
        key="review"
        className="clarification-content"
        aria-labelledby="clarification-review-heading"
      >
        <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
          <div>
            <h3
              id="clarification-review-heading"
              className="text-base font-medium"
            >
              {copy.review}
            </h3>
          </div>
          <button
            type="button"
            className="text-sm font-medium text-text-secondary underline-offset-4 hover:text-foreground hover:underline disabled:cursor-not-allowed disabled:opacity-50"
            disabled={isSubmitting}
            onClick={onClose}
          >
            {copy.close}
          </button>
        </div>

        <ol className="divide-y divide-border">
          {questions.map((question, index) => {
            const response = responses[question.id];
            return (
              <li key={question.id} className="py-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="break-words text-sm leading-6 text-text-secondary">
                      {question.question}
                    </p>
                    <p className="mt-1 break-words whitespace-pre-wrap text-sm font-medium leading-6">
                      {response?.status === 'answered'
                        ? response.answer
                        : copy.skipped}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="shrink-0 text-sm font-medium text-accent underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={isSubmitting}
                    onClick={() => editResponse(index, true)}
                  >
                    {copy.change}
                  </button>
                </div>
              </li>
            );
          })}
        </ol>

        {error ? (
          <div
            role="alert"
            className="mt-4 flex gap-3 border-l-2 border-negative bg-surface-subtle px-4 py-3 text-sm"
          >
            <AlertCircle
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-negative"
            />
            <p>{error}</p>
          </div>
        ) : null}

        <div className="mt-6 flex flex-col-reverse justify-between gap-3 sm:flex-row">
          <Button
            variant="secondary"
            disabled={isSubmitting}
            onClick={() => editResponse(questions.length - 1)}
          >
            <ArrowLeft aria-hidden="true" />
            {copy.back}
          </Button>
          <Button
            disabled={
              isSubmitting || orderedResponses.length !== questions.length
            }
            onClick={async () => {
              const succeeded = await onSubmit(orderedResponses);
              if (succeeded) {
                onClose();
              }
            }}
          >
            {isSubmitting ? (
              <>
                <LoaderCircle aria-hidden="true" className="animate-spin" />
                {copy.updating}
              </>
            ) : (
              <>
                {copy.update}
                <ArrowRight aria-hidden="true" />
              </>
            )}
          </Button>
        </div>
      </section>
    );
  }

  const canAnswer = answerText.trim().length > 0;
  return (
    <section
      key={currentQuestion.id}
      className="clarification-content"
      aria-labelledby="clarification-question-heading"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-text-muted">
            {copy.questionCount(currentIndex + 1, questions.length)} ·{' '}
            {priorityLabels[currentQuestion.priority]}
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
          className="text-sm font-medium text-text-secondary underline-offset-4 hover:text-foreground hover:underline"
          onClick={onClose}
        >
          {copy.close}
        </button>
      </div>

      <div
        className="mt-4 h-px overflow-hidden bg-border"
        role="progressbar"
        aria-label={copy.progress}
        aria-valuemin={1}
        aria-valuemax={questions.length}
        aria-valuenow={currentIndex + 1}
      >
        <div
          className="h-full bg-accent"
          style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }}
        />
      </div>

      <fieldset className="mt-6">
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
                onClick={() => {
                  setAnswerModes((current) => ({
                    ...current,
                    [currentQuestion.id]: 'suggested',
                  }));
                  setAnswerText(option.label);
                  setAnswerDrafts((current) => ({
                    ...current,
                    [currentQuestion.id]: option.label,
                  }));
                }}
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
            onClick={() => {
              const customDraft = customDrafts[currentQuestion.id] ?? '';
              setAnswerModes((current) => ({
                ...current,
                [currentQuestion.id]: 'custom',
              }));
              setAnswerText(customDraft);
              setAnswerDrafts((current) => ({
                ...current,
                [currentQuestion.id]: customDraft,
              }));
            }}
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
              setAnswerText(nextAnswer);
              setCustomDrafts((current) => ({
                ...current,
                [currentQuestion.id]: nextAnswer,
              }));
              setAnswerDrafts((current) => ({
                ...current,
                [currentQuestion.id]: nextAnswer,
              }));
            }}
          />
          <p className="mt-2 text-right text-xs tabular-nums text-text-muted">
            {answerText.length.toLocaleString()} /{' '}
            {MAX_CLIENT_ANSWER_LENGTH.toLocaleString()}
          </p>
        </div>
      ) : null}

      <div className="mt-6 flex flex-col-reverse justify-between gap-3 sm:flex-row">
        {currentIndex > 0 ? (
          <Button
            variant="secondary"
            onClick={() => editResponse(currentIndex - 1)}
          >
            <ArrowLeft aria-hidden="true" />
            {copy.back}
          </Button>
        ) : (
          <span />
        )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          <Button
            variant="secondary"
            onClick={() =>
              moveForward({
                questionId: currentQuestion.id,
                question: currentQuestion.question,
                status: 'skipped',
              })
            }
          >
            {copy.skip}
          </Button>
          <Button
            disabled={!canAnswer}
            onClick={() =>
              moveForward({
                questionId: currentQuestion.id,
                question: currentQuestion.question,
                status: 'answered',
                answer: answerText,
              })
            }
          >
            {returnToReview
              ? copy.saveChange
              : currentIndex === questions.length - 1
                ? copy.reviewAnswers
                : copy.next}
            <ArrowRight aria-hidden="true" />
          </Button>
        </div>
      </div>
    </section>
  );
}
