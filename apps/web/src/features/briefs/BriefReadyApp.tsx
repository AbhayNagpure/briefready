import { useLayoutEffect, useState } from 'react';

import { applyTheme, readInitialTheme } from '../../lib/theme';
import { AnalysisWorkspace } from './components/AnalysisWorkspace';
import { RequestInputScreen } from './components/RequestInputScreen';
import type { RequesterRole } from './requester-role';
import { useBriefAnalysis } from './useBriefAnalysis';

export function BriefReadyApp() {
  const [requesterRole, setRequesterRole] =
    useState<RequesterRole>('freelancer');
  const [theme, setTheme] = useState(readInitialTheme);
  const {
    analysis,
    analyze,
    clarificationError,
    clarify,
    error,
    isLoading,
    isClarifying,
    request,
    startNewBrief,
    updateRequest,
  } = useBriefAnalysis();

  useLayoutEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((currentTheme) => (currentTheme === 'dark' ? 'light' : 'dark'));
  };

  if (analysis) {
    return (
      <AnalysisWorkspace
        analysis={analysis}
        clarificationError={clarificationError}
        isClarifying={isClarifying}
        onClarify={clarify}
        onStartNew={startNewBrief}
        onThemeToggle={toggleTheme}
        theme={theme}
      />
    );
  }

  return (
    <RequestInputScreen
      error={error}
      isLoading={isLoading}
      onAnalyze={analyze}
      onRequestChange={updateRequest}
      onRequesterRoleChange={setRequesterRole}
      onThemeToggle={toggleTheme}
      request={request}
      requesterRole={requesterRole}
      theme={theme}
    />
  );
}
