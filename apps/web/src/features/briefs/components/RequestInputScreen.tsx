import { AlertCircle, ArrowRight, LoaderCircle, Shield } from 'lucide-react';
import type { FormEvent } from 'react';

import { Button } from '../../../components/ui/Button';
import { MAX_REQUEST_LENGTH } from '../../../lib/briefs-api';
import type { Theme } from '../../../lib/theme';
import { requesterRoleContent, type RequesterRole } from '../requester-role';
import { BriefReadyHeader } from './BriefReadyHeader';

type RequestInputScreenProps = {
  error: string | null;
  isLoading: boolean;
  onAnalyze: () => Promise<void>;
  onRequestChange: (value: string) => void;
  onRequesterRoleChange: (role: RequesterRole) => void;
  onThemeToggle: () => void;
  request: string;
  requesterRole: RequesterRole;
  theme: Theme;
};

export function RequestInputScreen({
  error,
  isLoading,
  onAnalyze,
  onRequestChange,
  onRequesterRoleChange,
  onThemeToggle,
  request,
  requesterRole,
  theme,
}: RequestInputScreenProps) {
  const content = requesterRoleContent[requesterRole];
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
    <div className="input-page min-h-screen bg-background text-foreground">
      <BriefReadyHeader
        appearance="input"
        onThemeToggle={onThemeToggle}
        theme={theme}
      />

      <main className="mx-auto w-full max-w-[760px] px-5 pb-16 pt-12 sm:px-8 sm:pb-20 sm:pt-20">
        <section aria-labelledby="request-page-title">
          <div className="text-center">
            <h1
              id="request-page-title"
              className="text-[2.5rem] font-medium leading-[1.08] tracking-[-0.035em] text-foreground sm:text-[3.25rem]"
            >
              {content.heading}
            </h1>
            <p className="mx-auto mt-4 max-w-xl text-base leading-6 text-text-secondary sm:text-lg sm:leading-7">
              {content.subtitle}
            </p>
          </div>

          <form className="mt-10 sm:mt-12" onSubmit={handleSubmit}>
            <div className="input-page__request-shell">
              <div className="relative z-[1]">
                <div className="flex items-center justify-between gap-4 px-5 pt-5">
                  <label
                    htmlFor="client-request"
                    className="input-page__request-label text-sm font-medium text-foreground"
                  >
                    {content.inputLabel}
                  </label>
                  <span className="text-xs tabular-nums text-text-secondary">
                    {request.length.toLocaleString()} /{' '}
                    {MAX_REQUEST_LENGTH.toLocaleString()}
                  </span>
                </div>

                <textarea
                  id="client-request"
                  name="clientRequest"
                  className="input-page__textarea min-h-[220px] w-full resize-y bg-transparent px-5 pb-5 pt-4 text-base leading-7 focus-visible:outline-none disabled:cursor-not-allowed"
                  maxLength={MAX_REQUEST_LENGTH}
                  placeholder={content.placeholder}
                  readOnly={isLoading}
                  required
                  aria-describedby={`request-guidance privacy-notice${error ? ' request-error' : ''}`}
                  aria-invalid={error ? true : undefined}
                  value={request}
                  onChange={(event) => onRequestChange(event.target.value)}
                />

                <p
                  id="request-guidance"
                  className="px-5 pb-4 text-sm leading-5 text-text-secondary"
                >
                  {content.helperText}
                </p>

                <div className="input-page__request-actions flex flex-col gap-3 border-t p-3 sm:flex-row sm:items-center sm:justify-between">
                  <button
                    type="button"
                    className="input-page__example h-11 rounded-lg px-3 text-sm font-medium disabled:cursor-not-allowed"
                    disabled={isLoading}
                    onClick={() => onRequestChange(content.exampleRequest)}
                  >
                    Use example
                  </button>

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <fieldset
                      className="input-page__role-selector flex h-11 items-center gap-1 rounded-lg p-1"
                      disabled={isLoading}
                    >
                      <legend className="sr-only">Your role</legend>
                      <span
                        className="px-2 text-xs text-text-secondary"
                        aria-hidden="true"
                      >
                        Your role
                      </span>

                      {(['freelancer', 'client'] as const).map((role) => (
                        <label
                          key={role}
                          className="input-page__role-option flex h-8 flex-1 cursor-pointer items-center justify-center rounded-md px-3 text-xs font-medium capitalize sm:flex-none"
                          data-selected={requesterRole === role}
                        >
                          <input
                            type="radio"
                            className="sr-only"
                            name="requesterRole"
                            value={role}
                            checked={requesterRole === role}
                            onChange={() => onRequesterRoleChange(role)}
                          />
                          {role}
                        </label>
                      ))}
                    </fieldset>

                    <Button
                      type="submit"
                      className="input-page__submit h-11 w-full rounded-lg px-5 sm:w-auto"
                      disabled={!canSubmit}
                      aria-busy={isLoading}
                    >
                      {isLoading ? (
                        <>
                          <LoaderCircle
                            aria-hidden="true"
                            className="animate-spin"
                          />
                          {content.loadingLabel}
                        </>
                      ) : (
                        <>
                          {content.buttonLabel}
                          <ArrowRight aria-hidden="true" />
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              </div>
            </div>

            {error ? (
              <div
                id="request-error"
                role="alert"
                className="input-page__error mt-4 flex items-start gap-3 border-l-2 px-4 py-3 text-sm"
              >
                <AlertCircle
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-negative"
                  strokeWidth={1.5}
                />
                <p>{error}</p>
              </div>
            ) : null}

            <p
              id="privacy-notice"
              className="mt-5 flex items-start gap-2 text-sm leading-5 text-text-secondary"
            >
              <Shield
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
                strokeWidth={1.5}
              />
              Your request is sent to an external AI provider. Remove private or
              sensitive details first.
            </p>

            <p className="sr-only" aria-live="polite">
              {isLoading ? 'Analyzing the client request' : ''}
            </p>
          </form>
        </section>
      </main>
    </div>
  );
}
