import { AlertCircle, ArrowRight, LoaderCircle, Shield } from 'lucide-react';
import type { FormEvent } from 'react';

import { Button } from '../../../components/ui/Button';
import { Textarea } from '../../../components/ui/Textarea';
import { MAX_REQUEST_LENGTH } from '../../../lib/briefs-api';
import { EXAMPLE_REQUEST } from '../useBriefAnalysis';
import { BriefReadyHeader } from './BriefReadyHeader';

type RequestInputScreenProps = {
  error: string | null;
  isLoading: boolean;
  onAnalyze: () => Promise<void>;
  onRequestChange: (value: string) => void;
  request: string;
};

export function RequestInputScreen({
  error,
  isLoading,
  onAnalyze,
  onRequestChange,
  request,
}: RequestInputScreenProps) {
  const canSubmit =
    !isLoading &&
    request.trim().length > 0 &&
    request.length <= MAX_REQUEST_LENGTH;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (canSubmit) {
      void onAnalyze();
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <BriefReadyHeader />

      <main className="mx-auto w-full max-w-3xl px-6 py-12 sm:px-8 sm:py-16">
        <div className="border-l-2 border-accent pl-5 sm:pl-6">
          <h1 className="text-2xl font-medium leading-8">
            Clarify a client request
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-6 text-text-secondary">
            Turn the client’s original wording into an evidence-linked project
            brief, deliverables checklist and focused clarification questions.
          </p>
        </div>

        <form className="mt-10" onSubmit={handleSubmit}>
          <div className="flex items-end justify-between gap-4">
            <label htmlFor="client-request" className="text-sm font-medium">
              Original client request
            </label>
            <span className="text-xs tabular-nums text-text-muted">
              {request.length.toLocaleString()} /{' '}
              {MAX_REQUEST_LENGTH.toLocaleString()}
            </span>
          </div>

          <Textarea
            id="client-request"
            name="clientRequest"
            className="mt-2"
            textareaSize="large"
            maxLength={MAX_REQUEST_LENGTH}
            placeholder="Paste the client’s request exactly as received"
            readOnly={isLoading}
            required
            aria-describedby="request-guidance privacy-notice"
            aria-invalid={error ? true : undefined}
            value={request}
            onChange={(event) => onRequestChange(event.target.value)}
          />

          <div
            id="request-guidance"
            className="mt-3 flex flex-col items-start justify-between gap-3 text-sm sm:flex-row sm:items-center"
          >
            <p className="text-text-secondary">
              Keep the original wording intact for accurate source quotations.
            </p>
            <button
              type="button"
              className="shrink-0 font-medium text-accent underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:text-text-muted"
              disabled={isLoading}
              onClick={() => onRequestChange(EXAMPLE_REQUEST)}
            >
              Use example request
            </button>
          </div>

          {error ? (
            <div
              role="alert"
              className="mt-5 flex items-start gap-3 border-l-2 border-negative bg-surface-subtle px-4 py-3 text-sm text-foreground"
            >
              <AlertCircle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-negative"
                strokeWidth={1.5}
              />
              <p>{error}</p>
            </div>
          ) : null}

          <div className="mt-6 flex flex-col-reverse items-stretch justify-between gap-4 sm:flex-row sm:items-center">
            <p
              id="privacy-notice"
              className="flex max-w-md items-start gap-2 text-sm leading-5 text-text-secondary"
            >
              <Shield
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-text-muted"
                strokeWidth={1.5}
              />
              Remove passwords, personal identifiers and payment details before
              analysis.
            </p>

            <Button type="submit" disabled={!canSubmit}>
              {isLoading ? (
                <>
                  <LoaderCircle aria-hidden="true" className="animate-spin" />
                  Analyzing request
                </>
              ) : (
                <>
                  Analyze request
                  <ArrowRight aria-hidden="true" />
                </>
              )}
            </Button>
          </div>

          <p className="sr-only" aria-live="polite">
            {isLoading ? 'Analyzing the client request' : ''}
          </p>
        </form>
      </main>
    </div>
  );
}
