import { useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';

import {
  applyLanguage,
  readInitialLanguage,
  type ContentLanguage,
} from '../../lib/language';
import { applyTheme, readInitialTheme } from '../../lib/theme';
import { AnalysisWorkspace } from './components/AnalysisWorkspace';
import { RequestInputScreen } from './components/RequestInputScreen';
import type { RequesterRole } from './requester-role';
import { useBriefAnalysis } from './useBriefAnalysis';

const runViewTransition = (update: () => void): void => {
  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (
    prefersReducedMotion ||
    typeof document.startViewTransition !== 'function'
  ) {
    update();
    return;
  }

  document.activeViewTransition?.skipTransition();
  document.startViewTransition(() => {
    flushSync(update);
  });
};

export function BriefReadyApp() {
  const [requesterRole, setRequesterRole] =
    useState<RequesterRole>('freelancer');
  const [theme, setTheme] = useState(readInitialTheme);
  const [language, setLanguage] = useState(readInitialLanguage);
  const {
    acceptInterview,
    analysis,
    analyze,
    answerInterviewQuestion,
    clarificationError,
    error,
    finishInterview,
    interviewSnapshot,
    isLoading,
    isClarifying,
    request,
    resumeInterview,
    skipInterviewQuestion,
    startInterview,
    startNewBrief,
    updateRequest,
  } = useBriefAnalysis(language);

  useLayoutEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useLayoutEffect(() => {
    applyLanguage(language);
  }, [language]);

  const toggleTheme = () => {
    runViewTransition(() => {
      setTheme((currentTheme) => (currentTheme === 'dark' ? 'light' : 'dark'));
    });
  };

  const changeLanguage = (nextLanguage: ContentLanguage) => {
    if (nextLanguage === language) {
      return;
    }

    runViewTransition(() => setLanguage(nextLanguage));
  };

  const handleStartNew = () => {
    runViewTransition(startNewBrief);
  };

  if (analysis) {
    return (
      <AnalysisWorkspace
        analysis={analysis}
        clarificationError={clarificationError}
        interviewSnapshot={interviewSnapshot}
        isClarifying={isClarifying}
        language={language}
        onInterviewAccept={acceptInterview}
        onInterviewAnswer={answerInterviewQuestion}
        onInterviewFinish={finishInterview}
        onInterviewResume={resumeInterview}
        onInterviewSkip={skipInterviewQuestion}
        onInterviewStart={startInterview}
        onLanguageChange={changeLanguage}
        onStartNew={handleStartNew}
        onThemeToggle={toggleTheme}
        theme={theme}
      />
    );
  }

  return (
    <RequestInputScreen
      error={error}
      isLoading={isLoading}
      language={language}
      onAnalyze={analyze}
      onLanguageChange={changeLanguage}
      onRequestChange={updateRequest}
      onRequesterRoleChange={setRequesterRole}
      onThemeToggle={toggleTheme}
      request={request}
      requesterRole={requesterRole}
      theme={theme}
    />
  );
}
