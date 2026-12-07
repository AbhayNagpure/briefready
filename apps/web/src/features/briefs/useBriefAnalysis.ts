import { useCallback, useEffect, useRef, useState } from 'react';

import {
  analyzeBrief,
  BriefsApiError,
  clarifyBrief,
  type AnalyzeResponse,
  type ClarificationAnswer,
  type ClientAnswerRecord,
} from '../../lib/briefs-api';
import { uiCopy, type ContentLanguage } from '../../lib/language';

const isAbortError = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'AbortError';

export function useBriefAnalysis(language: ContentLanguage) {
  const [request, setRequest] = useState('');
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isClarifying, setIsClarifying] = useState(false);
  const [clarificationError, setClarificationError] = useState<string | null>(
    null,
  );
  const [answerHistory, setAnswerHistory] = useState<ClientAnswerRecord[]>([]);
  const activeRequest = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      activeRequest.current?.abort();
    },
    [],
  );

  const updateRequest = useCallback((value: string) => {
    setRequest(value);
    setError(null);
  }, []);

  const analyze = useCallback(async () => {
    if (isLoading || activeRequest.current !== null) {
      return;
    }

    const controller = new AbortController();
    activeRequest.current = controller;
    setError(null);
    setIsLoading(true);

    try {
      const result = await analyzeBrief(request, language, controller.signal);
      setAnalysis(result);
    } catch (caughtError) {
      if (isAbortError(caughtError)) {
        return;
      }

      setError(
        caughtError instanceof BriefsApiError
          ? uiCopy[language].errors.analysis[caughtError.kind]
          : uiCopy[language].errors.unknownAnalysis,
      );
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setIsLoading(false);
      }
    }
  }, [isLoading, language, request]);

  const startNewBrief = useCallback(() => {
    activeRequest.current?.abort();
    activeRequest.current = null;
    setAnalysis(null);
    setError(null);
    setIsLoading(false);
    setRequest('');
    setAnswerHistory([]);
    setClarificationError(null);
    setIsClarifying(false);
  }, []);

  const clarify = useCallback(
    async (answers: ClarificationAnswer[]): Promise<boolean> => {
      if (analysis === null || isClarifying || activeRequest.current !== null) {
        return false;
      }

      const controller = new AbortController();
      activeRequest.current = controller;
      setClarificationError(null);
      setIsClarifying(true);

      try {
        const result = await clarifyBrief(
          {
            language: analysis.language,
            originalRequest: analysis.originalRequest,
            previousAnalysis: analysis,
            previousAnswers: answerHistory,
            answers,
          },
          controller.signal,
        );
        setAnalysis(result.analysis);
        setAnswerHistory(result.answerHistory);
        return true;
      } catch (caughtError) {
        if (isAbortError(caughtError)) {
          return false;
        }

        setClarificationError(
          caughtError instanceof BriefsApiError
            ? uiCopy[language].errors.clarification[caughtError.kind]
            : uiCopy[language].errors.unknownClarification,
        );
        return false;
      } finally {
        if (activeRequest.current === controller) {
          activeRequest.current = null;
          setIsClarifying(false);
        }
      }
    },
    [analysis, answerHistory, isClarifying, language],
  );

  return {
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
  };
}
