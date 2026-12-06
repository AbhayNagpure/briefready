import { AlertCircle, ArrowLeft, ArrowRight, LoaderCircle } from 'lucide-react';
import { useState } from 'react';

import { Button } from '../../../components/ui/Button';
import { Textarea } from '../../../components/ui/Textarea';
import {
  MAX_CLIENT_ANSWER_LENGTH,
  type ClarificationAnswer,
  type ClarificationQuestion,
} from '../../../lib/briefs-api';

type ClarificationFlowProps = {
  error: string | null;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (answers: ClarificationAnswer[]) => Promise<boolean>;
  questions: ClarificationQuestion[];
};

const priorityLabels = {
  high: 'High impact',
  medium: 'Medium impact',
  low: 'Low impact',
} as const;

export function ClarificationFlow({
  error,
  isSubmitting,
  onClose,
  onSubmit,
  questions,
}: ClarificationFlowProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answerText, setAnswerText] = useState('');
  const [responses, setResponses] = useState<
    Record<string, ClarificationAnswer>
  >({});
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [isReviewing, setIsReviewing] = useState(false);
  const [returnToReview, setReturnToReview] = useState(false);
  const currentQuestion = questions[currentIndex];

  if (currentQuestion === undefined) {
    return null;
  }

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
      <section aria-labelledby="clarification-review-heading">
        <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
          <div>
            <h3
              id="clarification-review-heading"
              className="text-base font-medium"
            >
              Review answers
            </h3>
          </div>
          <button
            type="button"
            className="text-sm font-medium text-text-secondary underline-offset-4 hover:text-foreground hover:underline disabled:cursor-not-allowed disabled:opacity-50"
            disabled={isSubmitting}
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <ol className="divide-y divide-border">
          {questions.map((question, index) => {
            const response = responses[question.id];
            return (
              <li key={question.id} className="py-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm leading-6 text-text-secondary">
                      {question.question}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-sm font-medium leading-6">
                      {response?.status === 'answered'
                        ? response.answer
                        : 'Skipped — this decision will remain unresolved.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="shrink-0 text-sm font-medium text-accent underline-offset-4 hover:underline"
                    onClick={() => editResponse(index, true)}
                  >
                    Change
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
            Back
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
                Updating brief
              </>
            ) : (
              <>
                Update brief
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
    <section aria-labelledby="clarification-question-heading">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-text-muted">
            Question {currentIndex + 1} of {questions.length} ·{' '}
            {priorityLabels[currentQuestion.priority]}
          </p>
          <h3
            id="clarification-question-heading"
            className="mt-2 max-w-xl text-lg font-medium leading-7"
          >
            {currentQuestion.question}
          </h3>
        </div>
        <button
          type="button"
          className="text-sm font-medium text-text-secondary underline-offset-4 hover:text-foreground hover:underline"
          onClick={onClose}
        >
          Close
        </button>
      </div>

      <div
        className="mt-4 h-px overflow-hidden bg-border"
        role="progressbar"
        aria-label="Clarification progress"
        aria-valuemin={1}
        aria-valuemax={questions.length}
        aria-valuenow={currentIndex + 1}
      >
        <div
          className="h-full bg-accent"
          style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }}
        />
      </div>

      <label
        htmlFor="clarification-answer"
        className="mt-5 block text-sm font-medium"
      >
        Answer
      </label>
      <Textarea
        id="clarification-answer"
        className="mt-2"
        maxLength={MAX_CLIENT_ANSWER_LENGTH}
        placeholder="Type the client’s answer"
        textareaSize="compact"
        value={answerText}
        onChange={(event) => {
          const nextAnswer = event.target.value;
          setAnswerText(nextAnswer);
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

      <div className="mt-6 flex flex-col-reverse justify-between gap-3 sm:flex-row">
        {currentIndex > 0 ? (
          <Button
            variant="secondary"
            onClick={() => editResponse(currentIndex - 1)}
          >
            <ArrowLeft aria-hidden="true" />
            Back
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
            Skip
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
              ? 'Save change'
              : currentIndex === questions.length - 1
                ? 'Review answers'
                : 'Next'}
            <ArrowRight aria-hidden="true" />
          </Button>
        </div>
      </div>
    </section>
  );
}
