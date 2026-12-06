import { useCallback, useEffect, useState } from 'react';

import type {
  AnalyzeResponse,
  ClarificationQuestion,
  Deliverable,
} from '../../lib/briefs-api';
import {
  createEditableBriefValues,
  type BriefFieldKey,
  type EditableBriefValues,
  type EditableDeliverable,
  type EditableQuestion,
} from './output-formatters';

type DeliverableUpdates = Partial<
  Pick<EditableDeliverable, 'completed' | 'description' | 'name'>
>;
type QuestionUpdates = Partial<Pick<EditableQuestion, 'priority' | 'question'>>;

export function useEditableAnalysis(analysis: AnalyzeResponse) {
  const [briefValues, setBriefValues] = useState<EditableBriefValues>(() =>
    createEditableBriefValues(analysis.brief),
  );
  const [deliverables, setDeliverables] = useState<EditableDeliverable[]>(() =>
    analysis.deliverables.map((deliverable) => ({
      ...deliverable,
      completed: false,
    })),
  );
  const [questions, setQuestions] = useState<EditableQuestion[]>(
    analysis.clarificationQuestions,
  );
  const [isDirty, setIsDirty] = useState(false);

  useEffect(() => {
    if (!isDirty) {
      return;
    }

    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };

    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [isDirty]);

  const updateBriefField = useCallback((key: BriefFieldKey, value: string) => {
    setBriefValues((currentValues) => ({
      ...currentValues,
      [key]: value,
    }));
    setIsDirty(true);
  }, []);

  const updateDeliverable = useCallback(
    (id: Deliverable['id'], updates: DeliverableUpdates) => {
      setDeliverables((currentDeliverables) =>
        currentDeliverables.map((deliverable) =>
          deliverable.id === id ? { ...deliverable, ...updates } : deliverable,
        ),
      );
      setIsDirty(true);
    },
    [],
  );

  const updateQuestion = useCallback(
    (id: ClarificationQuestion['id'], updates: QuestionUpdates) => {
      setQuestions((currentQuestions) =>
        currentQuestions.map((question) =>
          question.id === id ? { ...question, ...updates } : question,
        ),
      );
      setIsDirty(true);
    },
    [],
  );

  return {
    briefValues,
    deliverables,
    isDirty,
    questions,
    updateBriefField,
    updateDeliverable,
    updateQuestion,
  };
}
