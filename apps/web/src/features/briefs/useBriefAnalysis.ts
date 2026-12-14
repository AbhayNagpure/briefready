import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  advanceInterview as requestInterviewTransition,
  analyzeBrief,
  approveAcceptanceCriteria,
  applyScopeProposal,
  assessProjectReadiness,
  BriefsApiError,
  clarifyBrief as requestClarification,
  negotiateScope,
  type AnalyzeResponse,
  type ClarificationQuestion,
  type ClientAnswerRecord,
  type InterviewAction,
  type InterviewSnapshot,
  type ReadinessAssessment,
  type ScopeNegotiation,
} from '../../lib/briefs-api';
import { uiCopy, type ContentLanguage } from '../../lib/language';
import {
  applyGeneratedReadinessAssessment,
  blockingClarificationQuestions,
  reconcileReadinessAfterAnalysisUpdateState,
  type EditableAcceptanceCriterion,
} from './readiness-state';
import type {
  EditableAnalysisDraft,
  RecoverableProjectState,
  ScopeNegotiationDraft,
} from './draft-storage';

const isAbortError = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'AbortError';

type ScopePriorityAssignments =
  ScopeNegotiation['proposals'][number]['priorities'];

export function useBriefAnalysis(
  language: ContentLanguage,
  initialProject?: RecoverableProjectState,
) {
  const [request, setRequest] = useState(initialProject?.request ?? '');
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(
    initialProject?.analysis ?? null,
  );
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isClarifying, setIsClarifying] = useState(false);
  const [clarificationError, setClarificationError] = useState<string | null>(
    null,
  );
  const [answerHistory, setAnswerHistory] = useState<ClientAnswerRecord[]>(
    initialProject?.answerHistory ?? [],
  );
  const [interviewSnapshot, setInterviewSnapshot] =
    useState<InterviewSnapshot | null>(
      initialProject?.interviewSnapshot ?? null,
    );
  const [editableAnalysis, setEditableAnalysis] =
    useState<EditableAnalysisDraft | null>(
      initialProject?.editableAnalysis ?? null,
    );
  const [scopeNegotiation, setScopeNegotiation] =
    useState<ScopeNegotiation | null>(initialProject?.scopeNegotiation ?? null);
  const [scopeDraft, setScopeDraft] = useState<ScopeNegotiationDraft | null>(
    initialProject?.scopeDraft ?? null,
  );
  const [scopeNegotiationError, setScopeNegotiationError] = useState<
    string | null
  >(null);
  const [isNegotiatingScope, setIsNegotiatingScope] = useState(false);
  const [isApplyingScope, setIsApplyingScope] = useState(false);
  const initialHasReadinessAssessment =
    initialProject?.readinessAssessment != null;
  const [readinessAssessment, setReadinessAssessment] =
    useState<ReadinessAssessment | null>(
      initialProject?.readinessAssessment ?? null,
    );
  const [readinessCriteria, setReadinessCriteria] = useState<
    EditableAcceptanceCriterion[]
  >(
    initialHasReadinessAssessment
      ? (initialProject?.readinessCriteria ?? [])
      : [],
  );
  const [readinessError, setReadinessError] = useState<string | null>(null);
  const [isAssessingReadiness, setIsAssessingReadiness] = useState(false);
  const [isApprovingReadiness, setIsApprovingReadiness] = useState(false);
  const [editedReadinessCriterionIds, setEditedReadinessCriterionIds] =
    useState(
      () =>
        new Set(
          initialHasReadinessAssessment
            ? (initialProject?.editedReadinessCriterionIds ?? [])
            : [],
        ),
    );
  const hasReadinessEdits = editedReadinessCriterionIds.size > 0;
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
        setEditableAnalysis(null);
        setScopeNegotiation(null);
        setScopeDraft(null);
        setScopeNegotiationError(null);
        setReadinessAssessment(null);
        setReadinessCriteria([]);
        setReadinessError(null);
        setEditedReadinessCriterionIds(new Set());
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
    setEditableAnalysis(null);
    setClarificationError(null);
    setIsClarifying(false);
    setScopeNegotiation(null);
    setScopeDraft(null);
    setScopeNegotiationError(null);
    setIsNegotiatingScope(false);
    setIsApplyingScope(false);
    setReadinessAssessment(null);
    setReadinessCriteria([]);
    setReadinessError(null);
    setIsAssessingReadiness(false);
    setIsApprovingReadiness(false);
    setEditedReadinessCriterionIds(new Set());
  }, []);

  const reconcileReadinessAfterAnalysisUpdate = useCallback(
    (nextAnalysis: AnalyzeResponse) => {
      const nextState = reconcileReadinessAfterAnalysisUpdateState({
        readinessOverlay: nextAnalysis.readinessOverlay,
        currentAssessment: readinessAssessment,
        currentCriteria: readinessCriteria,
        editedIds: editedReadinessCriterionIds,
      });

      setReadinessAssessment(nextState.assessment);
      setReadinessCriteria(nextState.criteria);
      setEditedReadinessCriterionIds(nextState.editedIds);
      setReadinessError(null);
    },
    [editedReadinessCriterionIds, readinessAssessment, readinessCriteria],
  );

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
        reconcileReadinessAfterAnalysisUpdate(result.analysis);
        setInterviewSnapshot(result.snapshot);
        setAnswerHistory(result.snapshot.answerHistory);
        setScopeNegotiation(null);
        setScopeDraft(null);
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
    [
      analysis,
      interviewSnapshot,
      isClarifying,
      language,
      reconcileReadinessAfterAnalysisUpdate,
    ],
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

  const resolveBlockingQuestion = useCallback(
    async (
      question: ClarificationQuestion,
      answer: string,
    ): Promise<boolean> => {
      if (analysis === null || isClarifying || activeRequest.current !== null) {
        return false;
      }

      const controller = new AbortController();
      activeRequest.current = controller;
      setClarificationError(null);
      setIsClarifying(true);

      try {
        const clarified = await requestClarification(
          {
            language: analysis.language,
            originalRequest: analysis.originalRequest,
            previousAnalysis: analysis,
            previousAnswers: answerHistory,
            answers: [
              {
                questionId: question.id,
                question: question.question,
                status: 'answered',
                answer,
              },
            ],
          },
          controller.signal,
        );
        if (activeRequest.current !== controller) {
          return false;
        }

        const hadReadinessAssessment = readinessAssessment !== null;
        const validRequirementIds = new Set(
          clarified.analysis.requirements.map(({ id }) => id),
        );
        const unresolvedRequirementIds = new Set(
          clarified.analysis.requirements
            .filter(({ status }) => status !== 'confirmed')
            .map(({ id }) => id),
        );

        setAnalysis(clarified.analysis);
        setAnswerHistory(clarified.answerHistory);
        setInterviewSnapshot((currentSnapshot) =>
          currentSnapshot === null
            ? null
            : {
                ...currentSnapshot,
                answerHistory: clarified.answerHistory,
                askedDecisions: currentSnapshot.askedDecisions.filter(
                  ({ requirementId }) => validRequirementIds.has(requirementId),
                ),
                skippedDecisions: currentSnapshot.skippedDecisions.filter(
                  ({ requirementId }) =>
                    unresolvedRequirementIds.has(requirementId),
                ),
              },
        );
        setScopeNegotiation(null);
        setScopeDraft(null);
        setScopeNegotiationError(null);
        reconcileReadinessAfterAnalysisUpdate(clarified.analysis);

        const remainingBlockers = blockingClarificationQuestions(
          clarified.analysis,
          null,
        );
        if (
          hadReadinessAssessment &&
          remainingBlockers.length === 0 &&
          clarified.analysis.scopeOverlay !== undefined
        ) {
          try {
            const updatedAssessment = await assessProjectReadiness(
              clarified.analysis,
              controller.signal,
            );
            if (activeRequest.current === controller) {
              const nextReadiness = applyGeneratedReadinessAssessment({
                nextAssessment: updatedAssessment,
                currentAssessment: null,
                currentCriteria: [],
                editedIds: new Set(),
              });
              setReadinessAssessment(nextReadiness.assessment);
              setReadinessCriteria(nextReadiness.criteria);
              setEditedReadinessCriterionIds(nextReadiness.editedIds);
              setReadinessError(null);
            }
          } catch (readinessCaughtError) {
            if (isAbortError(readinessCaughtError)) {
              return true;
            }
            setReadinessError(
              readinessCaughtError instanceof BriefsApiError
                ? uiCopy[language].errors.readiness[readinessCaughtError.kind]
                : uiCopy[language].errors.unknownReadiness,
            );
          }
        }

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
    [
      analysis,
      answerHistory,
      isClarifying,
      language,
      readinessAssessment,
      reconcileReadinessAfterAnalysisUpdate,
    ],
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
      const firstProposal = result.proposals[0];
      setScopeDraft(
        firstProposal === undefined
          ? null
          : {
              selectedProposalId: firstProposal.id,
              priorities: firstProposal.priorities,
              status: 'draft',
            },
      );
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
        reconcileReadinessAfterAnalysisUpdate(result.analysis);
        setScopeNegotiation(null);
        setScopeDraft(null);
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
    [
      analysis,
      language,
      reconcileReadinessAfterAnalysisUpdate,
      scopeNegotiation,
    ],
  );

  const generateReadiness = useCallback(async (): Promise<boolean> => {
    if (analysis === null || activeRequest.current !== null) {
      return false;
    }

    const controller = new AbortController();
    activeRequest.current = controller;
    setReadinessError(null);
    setIsAssessingReadiness(true);

    try {
      const assessment = await assessProjectReadiness(
        analysis,
        controller.signal,
      );
      if (activeRequest.current !== controller) {
        return false;
      }

      const nextState = applyGeneratedReadinessAssessment({
        nextAssessment: assessment,
        currentAssessment: readinessAssessment,
        currentCriteria: readinessCriteria,
        editedIds: editedReadinessCriterionIds,
      });

      setEditedReadinessCriterionIds(nextState.editedIds);
      setReadinessAssessment(nextState.assessment);
      setReadinessCriteria(nextState.criteria);
      return true;
    } catch (caughtError) {
      if (isAbortError(caughtError)) {
        return false;
      }

      setReadinessError(
        caughtError instanceof BriefsApiError
          ? uiCopy[language].errors.readiness[caughtError.kind]
          : uiCopy[language].errors.unknownReadiness,
      );
      return false;
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setIsAssessingReadiness(false);
      }
    }
  }, [
    analysis,
    editedReadinessCriterionIds,
    language,
    readinessAssessment,
    readinessCriteria,
  ]);

  const updateReadinessCriterion = useCallback(
    (criterionId: string, statement: string) => {
      setEditedReadinessCriterionIds((currentIds) => {
        const nextIds = new Set(currentIds);
        nextIds.add(criterionId);
        return nextIds;
      });
      setReadinessCriteria((currentCriteria) =>
        currentCriteria.map((criterion) =>
          criterion.id === criterionId
            ? { ...criterion, statement }
            : criterion,
        ),
      );
      setReadinessError(null);
    },
    [],
  );

  const approveReadiness = useCallback(async (): Promise<boolean> => {
    if (
      analysis === null ||
      readinessAssessment === null ||
      activeRequest.current !== null
    ) {
      return false;
    }

    const controller = new AbortController();
    activeRequest.current = controller;
    setReadinessError(null);
    setIsApprovingReadiness(true);

    try {
      const result = await approveAcceptanceCriteria(
        {
          analysis,
          assessment: readinessAssessment,
          criteria: readinessCriteria,
          action: { type: 'approve' },
        },
        controller.signal,
      );
      if (activeRequest.current !== controller) {
        return false;
      }

      setAnalysis(result.analysis);
      setReadinessAssessment(result.assessment);
      setReadinessCriteria(result.assessment.acceptanceCriteria);
      setEditedReadinessCriterionIds(new Set());
      return true;
    } catch (caughtError) {
      if (isAbortError(caughtError)) {
        return false;
      }

      if (
        caughtError instanceof BriefsApiError &&
        caughtError.kind === 'stale-readiness'
      ) {
        setReadinessAssessment(null);
        setReadinessCriteria([]);
        setEditedReadinessCriterionIds(new Set());
      }
      setReadinessError(
        caughtError instanceof BriefsApiError
          ? uiCopy[language].errors.readiness[caughtError.kind]
          : uiCopy[language].errors.unknownReadiness,
      );
      return false;
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setIsApprovingReadiness(false);
      }
    }
  }, [analysis, language, readinessAssessment, readinessCriteria]);

  const recoverableProject = useMemo(
    () =>
      ({
        request,
        analysis,
        answerHistory,
        interviewSnapshot,
        editableAnalysis,
        scopeNegotiation,
        scopeDraft,
        readinessAssessment,
        readinessCriteria,
        editedReadinessCriterionIds: [...editedReadinessCriterionIds],
      }) satisfies RecoverableProjectState,
    [
      analysis,
      answerHistory,
      editableAnalysis,
      editedReadinessCriterionIds,
      interviewSnapshot,
      readinessAssessment,
      readinessCriteria,
      request,
      scopeDraft,
      scopeNegotiation,
    ],
  );

  return {
    acceptInterview,
    analysis,
    analyze,
    approveScopeOption,
    approveReadiness,
    answerInterviewQuestion,
    clarificationError,
    error,
    finishInterview,
    interviewSnapshot,
    editableAnalysis,
    isApplyingScope,
    isApprovingReadiness,
    isAssessingReadiness,
    isLoading,
    isClarifying,
    isNegotiatingScope,
    request,
    readinessAssessment,
    readinessCriteria,
    readinessError,
    hasReadinessEdits,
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
    recoverableProject,
  };
}
