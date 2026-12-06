import type {
  ClarificationQuestion,
  Deliverable,
  ProjectBrief,
} from '../../lib/briefs-api';

export const briefFieldDefinitions = [
  ['projectName', 'Project name'],
  ['summary', 'Summary'],
  ['objectives', 'Objectives'],
  ['targetAudience', 'Target audience'],
  ['scope', 'Scope'],
  ['exclusions', 'Exclusions'],
  ['functionality', 'Functionality'],
  ['design', 'Design'],
  ['content', 'Content'],
  ['responsibilities', 'Responsibilities'],
  ['constraints', 'Constraints'],
  ['timeline', 'Timeline'],
  ['budget', 'Budget'],
  ['successCriteria', 'Success criteria'],
] as const satisfies ReadonlyArray<readonly [keyof ProjectBrief, string]>;

export type BriefFieldKey = (typeof briefFieldDefinitions)[number][0];
export type EditableBriefValues = Record<BriefFieldKey, string>;
export type EditableDeliverable = Deliverable & { completed: boolean };
export type EditableQuestion = ClarificationQuestion;

export const createEditableBriefValues = (
  brief: ProjectBrief,
): EditableBriefValues =>
  Object.fromEntries(
    briefFieldDefinitions.map(([key]) => [key, brief[key].value]),
  ) as EditableBriefValues;

export const formatBriefForCopy = (
  brief: ProjectBrief,
  values: EditableBriefValues,
) =>
  [
    'Project Brief',
    ...briefFieldDefinitions.map(
      ([key, label]) => `${label} [${brief[key].status}]\n${values[key]}`,
    ),
  ].join('\n\n');

export const formatDeliverablesForCopy = (
  deliverables: readonly EditableDeliverable[],
) =>
  [
    'Deliverables Checklist',
    ...deliverables.map(
      (deliverable) =>
        `- [${deliverable.completed ? 'x' : ' '}] ${deliverable.name}\n  ${deliverable.description}\n  Requirements: ${deliverable.requirementIds.join(', ')}`,
    ),
  ].join('\n\n');

export const formatQuestionsForCopy = (
  questions: readonly EditableQuestion[],
) =>
  [
    'Client Questions',
    ...questions.map(
      (question, index) =>
        `${index + 1}. [${question.priority}] ${question.question}\n   Requirements: ${question.requirementIds.join(', ')}`,
    ),
  ].join('\n\n');
