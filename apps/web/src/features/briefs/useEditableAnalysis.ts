import { useCallback, useEffect, useRef, useState } from 'react';

import type {
  AnalyzeResponse,
  ClarificationQuestion,
  Deliverable,
} from '../../lib/briefs-api';
import type { EditableAnalysisDraft } from './draft-storage';
import {
  briefFieldDefinitions,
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

export const requirementLinkKey = (requirementIds: readonly string[]) =>
  [...requirementIds].sort().join('|');

export const reconcileDeliverables = (
  current: readonly EditableDeliverable[],
  incoming: readonly EditableDeliverable[],
  editedKeys: ReadonlySet<string>,
): EditableDeliverable[] => {
  const currentByKey = new Map(
    current.map((item) => [requirementLinkKey(item.requirementIds), item]),
  );
  const incomingKeys = new Set(
    incoming.map((item) => requirementLinkKey(item.requirementIds)),
  );
  const merged = incoming.map((item) => {
    const key = requirementLinkKey(item.requirementIds);
    const edited = currentByKey.get(key);
    return editedKeys.has(key) && edited !== undefined
      ? {
          ...item,
          completed: edited.completed,
          description: edited.description,
          name: edited.name,
        }
      : item;
  });

  for (const item of current) {
    const key = requirementLinkKey(item.requirementIds);
    if (editedKeys.has(key) && !incomingKeys.has(key)) {
      merged.push({ ...item, id: `preserved-${item.id}-${key}` });
    }
  }

  return merged;
};

export const reconcileQuestions = (
  current: readonly EditableQuestion[],
  incoming: readonly EditableQuestion[],
  editedKeys: ReadonlySet<string>,
): EditableQuestion[] => {
  const currentByKey = new Map(
    current.map((item) => [requirementLinkKey(item.requirementIds), item]),
  );
  const incomingKeys = new Set(
    incoming.map((item) => requirementLinkKey(item.requirementIds)),
  );
  const merged = incoming.map((item) => {
    const key = requirementLinkKey(item.requirementIds);
    const edited = currentByKey.get(key);
    return editedKeys.has(key) && edited !== undefined
      ? { ...item, priority: edited.priority, question: edited.question }
      : item;
  });

  for (const item of current) {
    const key = requirementLinkKey(item.requirementIds);
    if (editedKeys.has(key) && !incomingKeys.has(key)) {
      merged.push({ ...item, id: `preserved-${item.id}-${key}` });
    }
  }

  return merged;
};

export const reconcileBriefValues = (
  currentValues: EditableBriefValues,
  incomingValues: EditableBriefValues,
  editedFields: ReadonlySet<BriefFieldKey>,
): EditableBriefValues =>
  Object.fromEntries(
    briefFieldDefinitions.map(([key]) => [
      key,
      editedFields.has(key) ? currentValues[key] : incomingValues[key],
    ]),
  ) as EditableBriefValues;

export function useEditableAnalysis(
  analysis: AnalyzeResponse,
  initialDraft: EditableAnalysisDraft | null,
  onDraftChange: (draft: EditableAnalysisDraft) => void,
) {
  const [briefValues, setBriefValues] = useState<EditableBriefValues>(() =>
    initialDraft === null
      ? createEditableBriefValues(analysis.brief, analysis.language)
      : initialDraft.briefValues,
  );
  const [deliverables, setDeliverables] = useState<EditableDeliverable[]>(() =>
    initialDraft === null
      ? analysis.deliverables.map((deliverable) => ({
          ...deliverable,
          completed: false,
        }))
      : initialDraft.deliverables,
  );
  const [questions, setQuestions] = useState<EditableQuestion[]>(() =>
    initialDraft === null
      ? analysis.clarificationQuestions
      : initialDraft.questions,
  );
  const hasSavedEdits =
    initialDraft !== null &&
    (initialDraft.editedBriefFields.length > 0 ||
      initialDraft.editedDeliverableKeys.length > 0 ||
      initialDraft.editedQuestionKeys.length > 0);
  const [isDirty, setIsDirty] = useState(hasSavedEdits);
  const editedBriefFields = useRef(
    new Set<BriefFieldKey>(initialDraft?.editedBriefFields ?? []),
  );
  const editedDeliverableKeys = useRef(
    new Set(initialDraft?.editedDeliverableKeys ?? []),
  );
  const editedQuestionKeys = useRef(
    new Set(initialDraft?.editedQuestionKeys ?? []),
  );

  useEffect(() => {
    setBriefValues((currentValues) => {
      const incomingValues = createEditableBriefValues(
        analysis.brief,
        analysis.language,
      );
      return reconcileBriefValues(
        currentValues,
        incomingValues,
        editedBriefFields.current,
      );
    });
    setDeliverables((currentDeliverables) =>
      reconcileDeliverables(
        currentDeliverables,
        analysis.deliverables.map((deliverable) => ({
          ...deliverable,
          completed: false,
        })),
        editedDeliverableKeys.current,
      ),
    );
    setQuestions((currentQuestions) =>
      reconcileQuestions(
        currentQuestions,
        analysis.clarificationQuestions,
        editedQuestionKeys.current,
      ),
    );
  }, [analysis]);

  useEffect(() => {
    onDraftChange({
      briefValues,
      deliverables,
      questions,
      editedBriefFields: [...editedBriefFields.current],
      editedDeliverableKeys: [...editedDeliverableKeys.current],
      editedQuestionKeys: [...editedQuestionKeys.current],
    });
  }, [briefValues, deliverables, onDraftChange, questions]);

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
    editedBriefFields.current.add(key);
    setBriefValues((currentValues) => ({
      ...currentValues,
      [key]: value,
    }));
    setIsDirty(true);
  }, []);

  const updateDeliverable = useCallback(
    (id: Deliverable['id'], updates: DeliverableUpdates) => {
      setDeliverables((currentDeliverables) =>
        currentDeliverables.map((deliverable) => {
          if (deliverable.id !== id) {
            return deliverable;
          }

          editedDeliverableKeys.current.add(
            requirementLinkKey(deliverable.requirementIds),
          );
          return { ...deliverable, ...updates };
        }),
      );
      setIsDirty(true);
    },
    [],
  );

  const updateQuestion = useCallback(
    (id: ClarificationQuestion['id'], updates: QuestionUpdates) => {
      setQuestions((currentQuestions) =>
        currentQuestions.map((question) => {
          if (question.id !== id) {
            return question;
          }

          editedQuestionKeys.current.add(
            requirementLinkKey(question.requirementIds),
          );
          return { ...question, ...updates };
        }),
      );
      setIsDirty(true);
    },
    [],
  );

  return {
    briefValues,
    deliverables,
    questions,
    updateBriefField,
    updateDeliverable,
    updateQuestion,
  };
}
