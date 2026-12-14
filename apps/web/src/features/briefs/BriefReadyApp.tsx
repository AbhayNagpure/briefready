import { useEffect, useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';

import {
  applyLanguage,
  readInitialLanguage,
  type ContentLanguage,
} from '../../lib/language';
import { applyTheme, readInitialTheme } from '../../lib/theme';
import { AnalysisWorkspace } from './components/AnalysisWorkspace';
import { RequestInputScreen } from './components/RequestInputScreen';
import {
  clearProjectDraft,
  PROJECT_DRAFT_VERSION,
  readProjectDraft,
  saveProjectDraft,
  shouldWarnAboutUnsavedDraft,
  type ProjectDraftSaveStatus,
} from './draft-storage';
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
  const [initialDraft] = useState(() => readProjectDraft());
  const [draftSaveStatus, setDraftSaveStatus] =
    useState<ProjectDraftSaveStatus>(initialDraft === null ? 'idle' : 'saved');
  const [requesterRole, setRequesterRole] = useState<RequesterRole>(
    initialDraft?.preferences.requesterRole ?? 'freelancer',
  );
  const [theme, setTheme] = useState(readInitialTheme);
  const [language, setLanguage] = useState(readInitialLanguage);
  const {
    acceptInterview,
    analysis,
    analyze,
    approveReadiness,
    approveScopeOption,
    answerInterviewQuestion,
    clarificationError,
    editableAnalysis,
    error,
    finishInterview,
    interviewSnapshot,
    hasReadinessEdits,
    isApplyingScope,
    isApprovingReadiness,
    isAssessingReadiness,
    isLoading,
    isClarifying,
    isNegotiatingScope,
    request,
    recoverableProject,
    readinessAssessment,
    readinessCriteria,
    readinessError,
    resolveBlockingQuestion,
    resumeInterview,
    scopeNegotiation,
    scopeDraft,
    scopeNegotiationError,
    generateScopeOptions,
    generateReadiness,
    skipInterviewQuestion,
    startInterview,
    startNewBrief,
    setEditableAnalysis,
    setScopeDraft,
    updateRequest,
    updateReadinessCriterion,
  } = useBriefAnalysis(language, initialDraft?.project);

  useEffect(() => {
    const hasProject =
      recoverableProject.request.length > 0 ||
      recoverableProject.analysis !== null;

    if (!hasProject) {
      clearProjectDraft();
      const statusTimer = window.setTimeout(
        () => setDraftSaveStatus('idle'),
        0,
      );
      return () => window.clearTimeout(statusTimer);
    }

    const statusTimer = window.setTimeout(
      () => setDraftSaveStatus('saving'),
      0,
    );
    const save = (reportStatus = true) => {
      const saved = saveProjectDraft({
        version: PROJECT_DRAFT_VERSION,
        preferences: { language, requesterRole, theme },
        project: recoverableProject,
      });

      if (reportStatus) {
        setDraftSaveStatus(saved ? 'saved' : 'error');
      }
    };
    const saveTimer = window.setTimeout(() => save(), 200);
    const saveBeforeLeaving = () => save(false);
    window.addEventListener('pagehide', saveBeforeLeaving);

    return () => {
      window.clearTimeout(statusTimer);
      window.clearTimeout(saveTimer);
      window.removeEventListener('pagehide', saveBeforeLeaving);
    };
  }, [language, recoverableProject, requesterRole, theme]);

  useEffect(() => {
    if (!shouldWarnAboutUnsavedDraft(draftSaveStatus)) {
      return;
    }

    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [draftSaveStatus]);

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
    runViewTransition(() => {
      clearProjectDraft();
      startNewBrief();
    });
  };

  if (analysis) {
    return (
      <AnalysisWorkspace
        analysis={analysis}
        clarificationError={clarificationError}
        draftSaveStatus={draftSaveStatus}
        editableAnalysis={editableAnalysis}
        interviewSnapshot={interviewSnapshot}
        isApplyingScope={isApplyingScope}
        isApprovingReadiness={isApprovingReadiness}
        isAssessingReadiness={isAssessingReadiness}
        isClarifying={isClarifying}
        isNegotiatingScope={isNegotiatingScope}
        language={language}
        onInterviewAccept={acceptInterview}
        onInterviewAnswer={answerInterviewQuestion}
        onInterviewFinish={finishInterview}
        onResolveBlockingQuestion={resolveBlockingQuestion}
        onInterviewResume={resumeInterview}
        onInterviewSkip={skipInterviewQuestion}
        onInterviewStart={startInterview}
        onApproveScope={approveScopeOption}
        onApproveReadiness={approveReadiness}
        onGenerateReadiness={generateReadiness}
        onGenerateScopeOptions={generateScopeOptions}
        onLanguageChange={changeLanguage}
        onEditableAnalysisChange={setEditableAnalysis}
        onScopeDraftChange={setScopeDraft}
        onStartNew={handleStartNew}
        onThemeToggle={toggleTheme}
        onUpdateReadinessCriterion={updateReadinessCriterion}
        readinessAssessment={readinessAssessment}
        readinessCriteria={readinessCriteria}
        readinessError={readinessError}
        hasReadinessEdits={hasReadinessEdits}
        scopeNegotiation={scopeNegotiation}
        scopeDraft={scopeDraft}
        scopeNegotiationError={scopeNegotiationError}
        theme={theme}
      />
    );
  }

  return (
    <RequestInputScreen
      error={error}
      draftSaveStatus={draftSaveStatus}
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
