import { AlertCircle, ArrowRight, LoaderCircle, Shield } from 'lucide-react';
import type { FormEvent } from 'react';

import { AutoResizeTextarea } from '../../../components/ui/AutoResizeTextarea';
import { Button } from '../../../components/ui/Button';
import { uiCopy, type ContentLanguage } from '../../../lib/language';
import type { Theme } from '../../../lib/theme';
import type { ProjectDraftSaveStatus } from '../draft-storage';
import {
  requesterRoleContentFor,
  shouldConfirmExampleReplacement,
  type RequesterRole,
} from '../requester-role';
import { BriefReadyHeader } from './BriefReadyHeader';
import { DraftSaveIndicator } from './DraftSaveIndicator';
import { RequesterRoleSelector } from './RequesterRoleSelector';

type RequestInputScreenProps = {
  error: string | null;
  draftSaveStatus: ProjectDraftSaveStatus;
  isLoading: boolean;
  language: ContentLanguage;
  onAnalyze: () => Promise<void>;
  onLanguageChange: (language: ContentLanguage) => void;
  onRequestChange: (value: string) => void;
  onRequesterRoleChange: (role: RequesterRole) => void;
  onThemeToggle: () => void;
  request: string;
  requesterRole: RequesterRole;
  theme: Theme;
};

export function RequestInputScreen({
  error,
  draftSaveStatus,
  isLoading,
  language,
  onAnalyze,
  onLanguageChange,
  onRequestChange,
  onRequesterRoleChange,
  onThemeToggle,
  request,
  requesterRole,
  theme,
}: RequestInputScreenProps) {
  const copy = uiCopy[language];
  const content = requesterRoleContentFor(language)[requesterRole];
  const canSubmit = !isLoading && request.trim().length > 0;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (canSubmit) {
      void onAnalyze();
    }
  };

  const useExample = () => {
    if (
      shouldConfirmExampleReplacement(request, content.exampleRequest) &&
      !window.confirm(copy.input.replaceExample)
    ) {
      return;
    }

    onRequestChange(content.exampleRequest);
  };

  return (
    <div className="input-page flex min-h-[100dvh] flex-col bg-background text-foreground">
      <BriefReadyHeader
        appearance="input"
        language={language}
        onLanguageChange={onLanguageChange}
        onThemeToggle={onThemeToggle}
        theme={theme}
      />

      <main className="mx-auto flex min-h-0 w-full max-w-[760px] flex-1 flex-col px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-8 sm:pb-8">
        <section
          className="flex min-h-0 flex-1 flex-col sm:justify-center sm:py-12"
          aria-labelledby="request-page-title"
        >
          <div className="flex flex-1 flex-col justify-center py-8 text-center sm:flex-none sm:py-0">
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

          <form
            className="input-page__form shrink-0 sm:mt-10"
            onSubmit={handleSubmit}
          >
            <div className="mb-3 flex justify-center sm:mb-4">
              <RequesterRoleSelector
                disabled={isLoading}
                language={language}
                value={requesterRole}
                onChange={onRequesterRoleChange}
              />
            </div>

            <div className="input-page__request-shell">
              <div className="relative z-[1]">
                <label htmlFor="client-request" className="sr-only">
                  {content.inputLabel}
                </label>

                <AutoResizeTextarea
                  id="client-request"
                  name="clientRequest"
                  className="input-page__textarea max-h-[min(42dvh,22rem)] w-full overflow-y-auto rounded-none border-0 bg-transparent px-5 pb-3 pt-5 text-base leading-7 shadow-none hover:border-transparent focus-visible:border-transparent focus-visible:outline-none focus-visible:ring-0 disabled:cursor-not-allowed disabled:bg-transparent"
                  placeholder={content.placeholder}
                  readOnly={isLoading}
                  required
                  rows={1}
                  style={{ minHeight: '5rem' }}
                  aria-describedby={`request-guidance privacy-notice${error ? ' request-error' : ''}`}
                  aria-invalid={error ? true : undefined}
                  value={request}
                  onChange={(event) => onRequestChange(event.target.value)}
                />

                <p id="request-guidance" className="sr-only">
                  {content.helperText}
                </p>

                <div className="input-page__request-actions flex items-center justify-between gap-2 border-t p-2 sm:gap-3 sm:p-3">
                  <button
                    type="button"
                    className="input-page__example h-9 shrink-0 whitespace-nowrap rounded-md px-2 text-xs font-medium disabled:cursor-not-allowed sm:h-10 sm:rounded-lg sm:px-3 sm:text-sm"
                    disabled={isLoading}
                    onClick={useExample}
                  >
                    {copy.input.useExample}
                  </button>

                  <Button
                    type="submit"
                    className="input-page__submit h-9 w-auto min-w-0 whitespace-nowrap rounded-md px-3 text-xs sm:h-10 sm:rounded-lg sm:px-5 sm:text-sm"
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
                        <ArrowRight
                          aria-hidden="true"
                          className="hidden sm:block"
                        />
                      </>
                    )}
                  </Button>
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
              className="mt-4 flex items-start gap-2 text-xs leading-4 text-text-secondary"
            >
              <Shield
                aria-hidden="true"
                className="mt-px size-3.5 shrink-0"
                strokeWidth={1.5}
              />
              {copy.input.privacy}
            </p>

            <DraftSaveIndicator
              className="mt-2"
              language={language}
              status={draftSaveStatus}
            />

            <p className="sr-only" aria-live="polite">
              {isLoading ? copy.input.loadingAnnouncement : ''}
            </p>
          </form>
        </section>
      </main>
    </div>
  );
}
