import { useCallback, useEffect, useRef, useState } from 'react';

import {
  advanceInterview as requestInterviewTransition,
  analyzeBrief,
  BriefsApiError,
  type AnalyzeResponse,
  type ClientAnswerRecord,
  type InterviewAction,
  type InterviewSnapshot,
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
  const [interviewSnapshot, setInterviewSnapshot] =
    useState<InterviewSnapshot | null>(null);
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
      if (activeRequest.current === controller) {
        setAnalysis(result);
        setAnswerHistory([]);
        setInterviewSnapshot(null);
      }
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
    setInterviewSnapshot(null);
    setClarificationError(null);
    setIsClarifying(false);
  }, []);

  const runInterviewAction = useCallback(
    async (action: InterviewAction): Promise<boolean> => {
      if (analysis === null || isClarifying || activeRequest.current !== null) {
        return false;
      }

      const controller = new AbortController();
      activeRequest.current = controller;
      setClarificationError(null);
      setIsClarifying(true);

      try {
        const result = await requestInterviewTransition(
          {
            previousAnalysis: analysis,
            snapshot: interviewSnapshot,
            expectedRevision: interviewSnapshot?.revision ?? 0,
            action,
          },
          controller.signal,
        );
        if (activeRequest.current !== controller) {
          return false;
        }
        setAnalysis(result.analysis);
        setInterviewSnapshot(result.snapshot);
        setAnswerHistory(result.snapshot.answerHistory);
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
    [analysis, interviewSnapshot, isClarifying, language],
  );

  const startInterview = useCallback((): Promise<boolean> => {
    if (interviewSnapshot !== null) {
      setClarificationError(null);
      return Promise.resolve(true);
    }

    return runInterviewAction({ type: 'start', answerHistory });
  }, [answerHistory, interviewSnapshot, runInterviewAction]);

  const respondToActiveQuestion = useCallback(
    (answer?: string): Promise<boolean> => {
      if (
        analysis === null ||
        interviewSnapshot?.phase !== 'asking' ||
        interviewSnapshot.activeQuestionId === null ||
        interviewSnapshot.activeRequirementId === null
      ) {
        return Promise.resolve(false);
      }

      const question = analysis.clarificationQuestions.find(
        ({ id }) => id === interviewSnapshot.activeQuestionId,
      );
      if (question === undefined) {
        return Promise.resolve(false);
      }

      const reference = {
        questionId: question.id,
        question: question.question,
      };
      return runInterviewAction(
        answer === undefined
          ? {
              type: 'skip',
              requirementId: interviewSnapshot.activeRequirementId,
              response: { ...reference, status: 'skipped' },
            }
          : {
              type: 'answer',
              requirementId: interviewSnapshot.activeRequirementId,
              response: { ...reference, status: 'answered', answer },
            },
      );
    },
    [analysis, interviewSnapshot, runInterviewAction],
  );

  const answerInterviewQuestion = useCallback(
    (answer: string) => respondToActiveQuestion(answer),
    [respondToActiveQuestion],
  );
  const skipInterviewQuestion = useCallback(
    () => respondToActiveQuestion(),
    [respondToActiveQuestion],
  );
  const finishInterview = useCallback(
    () => runInterviewAction({ type: 'finish' }),
    [runInterviewAction],
  );
  const resumeInterview = useCallback(
    () => runInterviewAction({ type: 'resume' }),
    [runInterviewAction],
  );
  const acceptInterview = useCallback(
    () => runInterviewAction({ type: 'accept' }),
    [runInterviewAction],
  );

  return {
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
  };
}
