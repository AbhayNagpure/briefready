import { useCallback, useEffect, useRef, useState } from 'react';

import {
  advanceInterview as requestInterviewTransition,
  analyzeBrief,
  applyScopeProposal,
  BriefsApiError,
  negotiateScope,
  type AnalyzeResponse,
  type ClientAnswerRecord,
  type InterviewAction,
  type InterviewSnapshot,
  type ScopeNegotiation,
} from '../../lib/briefs-api';
import { uiCopy, type ContentLanguage } from '../../lib/language';

const isAbortError = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'AbortError';

type ScopePriorityAssignments =
  ScopeNegotiation['proposals'][number]['priorities'];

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
  const [scopeNegotiation, setScopeNegotiation] =
    useState<ScopeNegotiation | null>(null);
  const [scopeNegotiationError, setScopeNegotiationError] = useState<
    string | null
  >(null);
  const [isNegotiatingScope, setIsNegotiatingScope] = useState(false);
  const [isApplyingScope, setIsApplyingScope] = useState(false);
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
        setScopeNegotiation(null);
        setScopeNegotiationError(null);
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
    setScopeNegotiation(null);
    setScopeNegotiationError(null);
    setIsNegotiatingScope(false);
    setIsApplyingScope(false);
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
        setScopeNegotiation(null);
        setScopeNegotiationError(null);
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

  const generateScopeOptions = useCallback(async (): Promise<boolean> => {
    if (analysis === null || activeRequest.current !== null) {
      return false;
    }

    const controller = new AbortController();
    activeRequest.current = controller;
    setScopeNegotiationError(null);
    setIsNegotiatingScope(true);

    try {
      const result = await negotiateScope(analysis, controller.signal);
      if (activeRequest.current !== controller) {
        return false;
      }
      setScopeNegotiation(result);
      return true;
    } catch (caughtError) {
      if (isAbortError(caughtError)) {
        return false;
      }

      setScopeNegotiationError(
        caughtError instanceof BriefsApiError
          ? uiCopy[language].errors.negotiation[caughtError.kind]
          : uiCopy[language].errors.unknownNegotiation,
      );
      return false;
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setIsNegotiatingScope(false);
      }
    }
  }, [analysis, language]);

  const approveScopeOption = useCallback(
    async (
      proposalId: string,
      priorities: ScopePriorityAssignments,
    ): Promise<boolean> => {
      if (
        analysis === null ||
        scopeNegotiation === null ||
        activeRequest.current !== null
      ) {
        return false;
      }
      const selectedProposal = scopeNegotiation.proposals.find(
        ({ id }) => id === proposalId,
      );
      if (selectedProposal === undefined) {
        return false;
      }
      const customizedNegotiation: ScopeNegotiation = {
        ...scopeNegotiation,
        proposals: scopeNegotiation.proposals.map((proposal) =>
          proposal.id === proposalId ? { ...proposal, priorities } : proposal,
        ),
      };

      const controller = new AbortController();
      activeRequest.current = controller;
      setScopeNegotiationError(null);
      setIsApplyingScope(true);

      try {
        const result = await applyScopeProposal(
          {
            analysis,
            negotiation: customizedNegotiation,
            action: { type: 'approve', proposalId },
          },
          controller.signal,
        );
        if (activeRequest.current !== controller) {
          return false;
        }
        setAnalysis(result.analysis);
        setScopeNegotiation(null);
        return true;
      } catch (caughtError) {
        if (isAbortError(caughtError)) {
          return false;
        }

        setScopeNegotiationError(
          caughtError instanceof BriefsApiError
            ? uiCopy[language].errors.negotiation[caughtError.kind]
            : uiCopy[language].errors.unknownNegotiation,
        );
        return false;
      } finally {
        if (activeRequest.current === controller) {
          activeRequest.current = null;
          setIsApplyingScope(false);
        }
      }
    },
    [analysis, language, scopeNegotiation],
  );

  return {
    acceptInterview,
    analysis,
    analyze,
    approveScopeOption,
    answerInterviewQuestion,
    clarificationError,
    error,
    finishInterview,
    interviewSnapshot,
    isApplyingScope,
    isLoading,
    isClarifying,
    isNegotiatingScope,
    request,
    resumeInterview,
    scopeNegotiation,
    scopeNegotiationError,
    generateScopeOptions,
    skipInterviewQuestion,
    startInterview,
    startNewBrief,
    updateRequest,
  };
}
