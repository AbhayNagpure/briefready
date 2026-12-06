import { useCallback, useEffect, useRef, useState } from 'react';

import {
  analyzeBrief,
  BriefsApiError,
  type AnalyzeResponse,
} from '../../lib/briefs-api';

export const EXAMPLE_REQUEST =
  'I need a modern portfolio website to showcase my video editing work. My budget is ₹15,000.';

export function useBriefAnalysis() {
  const [request, setRequest] = useState('');
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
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
  }, []);

  return {
    analysis,
    analyze,
    error,
    isLoading,
    request,
    startNewBrief,
    updateRequest,
  };
}
