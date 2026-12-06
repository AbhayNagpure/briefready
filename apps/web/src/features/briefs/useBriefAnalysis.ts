import { useCallback, useEffect, useRef, useState } from 'react';

import {
  analyzeBrief,
  BriefsApiError,
  clarifyBrief,
  type AnalyzeResponse,
  type ClarificationAnswer,
  type ClientAnswerRecord,
} from '../../lib/briefs-api';

export function useBriefAnalysis() {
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
      const result = await analyzeBrief(request, controller.signal);
      setAnalysis(result);
    } catch (caughtError) {
      if (
        caughtError instanceof DOMException &&
        caughtError.name === 'AbortError'
      ) {
        return;
      }

      setError(
        caughtError instanceof BriefsApiError
          ? caughtError.message
          : 'The request could not be analyzed. Please try again.',
      );
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setIsLoading(false);
      }
    }
  }, [isLoading, request]);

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
        if (
          caughtError instanceof DOMException &&
          caughtError.name === 'AbortError'
        ) {
          return false;
        }

        setClarificationError(
          caughtError instanceof BriefsApiError
            ? caughtError.message
            : 'The clarification could not be applied. Your draft and answers are unchanged.',
        );
        return false;
      } finally {
        if (activeRequest.current === controller) {
          activeRequest.current = null;
          setIsClarifying(false);
        }
      }
    },
    [analysis, answerHistory, isClarifying],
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
