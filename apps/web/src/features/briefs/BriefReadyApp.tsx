import { AnalysisWorkspace } from './components/AnalysisWorkspace';
import { RequestInputScreen } from './components/RequestInputScreen';
import { useBriefAnalysis } from './useBriefAnalysis';

export function BriefReadyApp() {
  const {
    analysis,
    analyze,
    error,
    isLoading,
    request,
    startNewBrief,
    updateRequest,
  } = useBriefAnalysis();

  if (analysis) {
    return <AnalysisWorkspace analysis={analysis} onStartNew={startNewBrief} />;
  }

  return (
    <RequestInputScreen
      error={error}
      isLoading={isLoading}
      onAnalyze={analyze}
      onRequestChange={updateRequest}
      request={request}
    />
  );
}
