import type {
  ClarificationQuestion,
  Deliverable,
  ProjectBrief,
} from '../../lib/briefs-api';

type BriefFieldDefinition = readonly [keyof ProjectBrief, string];

export const briefFieldGroups = [
  {
    label: 'Project',
    fields: [
      ['projectName', 'Project name'],
      ['summary', 'Summary'],
      ['objectives', 'Objectives'],
      ['targetAudience', 'Target audience'],
    ],
  },
  {
    label: 'Scope',
    fields: [
      ['scope', 'Scope'],
      ['exclusions', 'Exclusions'],
      ['functionality', 'Functionality'],
      ['design', 'Design'],
      ['content', 'Content'],
    ],
  },
  {
    label: 'Delivery',
    fields: [
      ['responsibilities', 'Responsibilities'],
      ['constraints', 'Constraints'],
      ['timeline', 'Timeline'],
      ['budget', 'Budget'],
      ['successCriteria', 'Success criteria'],
    ],
  },
] as const satisfies ReadonlyArray<{
  label: string;
  fields: ReadonlyArray<BriefFieldDefinition>;
}>;

export const briefFieldDefinitions: ReadonlyArray<BriefFieldDefinition> =
  briefFieldGroups.flatMap(
    ({ fields }) => fields as ReadonlyArray<BriefFieldDefinition>,
  );

export type BriefFieldKey = keyof ProjectBrief;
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
        `- [${deliverable.completed ? 'x' : ' '}] ${deliverable.name}\n  ${deliverable.description}`,
    ),
  ].join('\n\n');

export const formatQuestionsForCopy = (
  questions: readonly EditableQuestion[],
) =>
  [
    'Client Questions',
    ...questions.map(
      (question, index) =>
        `${index + 1}. [${question.priority}] ${question.question}`,
    ),
  ].join('\n\n');
