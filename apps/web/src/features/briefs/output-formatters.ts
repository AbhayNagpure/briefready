import type {
  ClarificationQuestion,
  Deliverable,
  ProjectBrief,
} from '../../lib/briefs-api';
import { TO_BE_CONFIRMED } from '../../lib/briefs-api';
import { uiCopy, type ContentLanguage } from '../../lib/language';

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

type BriefDocumentSection = {
  fields: readonly BriefFieldKey[];
  heading: keyof (typeof documentCopy)['english']['briefSections'];
  showFieldLabels?: boolean;
};

const documentCopy = {
  english: {
    briefTitle: 'Project Brief',
    deliverablesTitle: 'Deliverables Checklist',
    questionsTitle: 'Client Questions',
    noDeliverables: 'No confirmed deliverables yet.',
    noQuestions: 'No open questions.',
    briefSections: {
      overview: 'Project Overview',
      goal: 'Project Goal',
      audience: 'Target Audience',
      scope: 'Pages and Scope',
      features: 'Required Features',
      design: 'Design Preferences',
      content: 'Content Requirements',
      responsibilities: 'Responsibilities',
      technical: 'Technical Requirements',
      budgetTimeline: 'Budget and Timeline',
      exclusions: 'Out of Scope',
      completion: 'Completion Criteria',
      pending: 'Pending Decisions',
    },
    questionGroups: {
      high: 'Important Questions',
      medium: 'Planning Questions',
      low: 'Preference Questions',
    },
  },
  hinglish: {
    briefTitle: 'Project Brief',
    deliverablesTitle: 'Kaam ki Checklist',
    questionsTitle: 'Client ke Questions',
    noDeliverables: 'Abhi koi confirmed kaam nahi hai.',
    noQuestions: 'Koi open question nahi hai.',
    briefSections: {
      overview: 'Project ka Overview',
      goal: 'Project ka Goal',
      audience: 'Kaun Use Karega',
      scope: 'Pages aur Scope',
      features: 'Zaroori Features',
      design: 'Design ki Pasand',
      content: 'Content ki Zaroorat',
      responsibilities: 'Kaun Kya Karega',
      technical: 'Technical Zaroorat',
      budgetTimeline: 'Budget aur Timeline',
      exclusions: 'Scope ke Bahar',
      completion: 'Kaam Complete Kab Hoga',
      pending: 'Baaki Decisions',
    },
    questionGroups: {
      high: 'Zaroori Questions',
      medium: 'Planning Questions',
      low: 'Pasand ke Questions',
    },
  },
} as const satisfies Record<
  ContentLanguage,
  {
    briefTitle: string;
    deliverablesTitle: string;
    questionsTitle: string;
    noDeliverables: string;
    noQuestions: string;
    briefSections: Record<string, string>;
    questionGroups: Record<ClarificationQuestion['priority'], string>;
  }
>;

const briefDocumentSections = [
  {
    heading: 'overview',
    fields: ['projectName', 'summary'],
    showFieldLabels: true,
  },
  { heading: 'goal', fields: ['objectives'] },
  { heading: 'audience', fields: ['targetAudience'] },
  { heading: 'scope', fields: ['scope'] },
  { heading: 'features', fields: ['functionality'] },
  { heading: 'design', fields: ['design'] },
  { heading: 'content', fields: ['content'] },
  { heading: 'responsibilities', fields: ['responsibilities'] },
  { heading: 'technical', fields: ['constraints'] },
  {
    heading: 'budgetTimeline',
    fields: ['budget', 'timeline'],
    showFieldLabels: true,
  },
  { heading: 'exclusions', fields: ['exclusions'] },
  { heading: 'completion', fields: ['successCriteria'] },
] as const satisfies readonly BriefDocumentSection[];

const generatedValueHeadings = {
  confirmed: new Set(['Confirmed:', 'Confirm ho chuka hai:']),
  unresolved: new Set(['Needs an answer:', 'Answer chahiye:']),
  pending: ['Still open:', 'Abhi decide karna hai:'],
} as const;

const pendingPlaceholders = new Set<string>([
  TO_BE_CONFIRMED,
  uiCopy.english.requirements.pendingValue,
  uiCopy.hinglish.requirements.pendingValue,
]);

const cleanText = (value: string): string =>
  value
    .replaceAll('\r\n', '\n')
    .replaceAll('\r', '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const normalizeForComparison = (value: string): string =>
  cleanText(value).replace(/\s+/g, ' ').toLocaleLowerCase('en-IN');

const cleanLines = (lines: readonly string[]): string =>
  cleanText(lines.join('\n'));

const isPendingPlaceholder = (value: string): boolean =>
  pendingPlaceholders.has(value.trim());

type ParsedBriefValue = {
  confirmed: string;
  unresolved: string;
  needsDecision: boolean;
};

const parseBriefValue = (
  field: ProjectBrief[BriefFieldKey],
  rawValue: string,
): ParsedBriefValue => {
  const value = cleanText(rawValue);

  if (value.length === 0) {
    return {
      confirmed: '',
      unresolved: '',
      needsDecision: field.status !== 'confirmed',
    };
  }

  if (isPendingPlaceholder(value)) {
    return { confirmed: '', unresolved: '', needsDecision: true };
  }

  if (field.status !== 'unclear') {
    return { confirmed: value, unresolved: '', needsDecision: false };
  }

  const confirmedLines: string[] = [];
  const unresolvedLines: string[] = [];
  const unclassifiedLines: string[] = [];
  let mode: 'confirmed' | 'unresolved' | null = null;
  let foundGeneratedStructure = false;
  let foundPendingPlaceholder = false;

  for (const line of value.split('\n')) {
    const trimmedLine = line.trim();

    if (generatedValueHeadings.confirmed.has(trimmedLine)) {
      mode = 'confirmed';
      foundGeneratedStructure = true;
      continue;
    }

    if (generatedValueHeadings.unresolved.has(trimmedLine)) {
      mode = 'unresolved';
      foundGeneratedStructure = true;
      continue;
    }

    const pendingPrefix = generatedValueHeadings.pending.find((prefix) =>
      trimmedLine.startsWith(prefix),
    );

    if (pendingPrefix !== undefined) {
      const pendingValue = trimmedLine.slice(pendingPrefix.length).trim();
      foundGeneratedStructure = true;
      foundPendingPlaceholder = true;

      if (pendingValue.length > 0 && !isPendingPlaceholder(pendingValue)) {
        unresolvedLines.push(pendingValue);
      }
      continue;
    }

    const lineEndsWithPlaceholder = [...pendingPlaceholders].some(
      (placeholder) => trimmedLine.endsWith(`: ${placeholder}`),
    );

    if (isPendingPlaceholder(trimmedLine) || lineEndsWithPlaceholder) {
      foundPendingPlaceholder = true;
      continue;
    }

    if (mode === 'confirmed') {
      confirmedLines.push(line);
    } else if (mode === 'unresolved') {
      unresolvedLines.push(line);
    } else {
      unclassifiedLines.push(line);
    }
  }

  if (foundGeneratedStructure) {
    return {
      confirmed: cleanLines([...unclassifiedLines, ...confirmedLines]),
      unresolved: cleanLines(unresolvedLines),
      needsDecision:
        foundPendingPlaceholder || cleanLines(unresolvedLines).length > 0,
    };
  }

  const unclassifiedValue = cleanLines(unclassifiedLines);

  if (foundPendingPlaceholder) {
    return {
      confirmed: '',
      unresolved: unclassifiedValue,
      needsDecision: true,
    };
  }

  // A generated unresolved value always contains the structured labels above.
  // A plain replacement therefore represents the user's edited document text.
  return {
    confirmed: value,
    unresolved: '',
    needsDecision: false,
  };
};

const formatLabeledValue = (label: string, value: string): string =>
  value.includes('\n') || value.startsWith('- ')
    ? `${label}:\n${value}`
    : `${label}: ${value}`;

const indentText = (value: string): string =>
  value
    .split('\n')
    .map((line) => (line.length === 0 ? '' : `  ${line}`))
    .join('\n');

export const briefFieldGroupsFor = (language: ContentLanguage) => {
  const { fields, groups } = uiCopy[language].briefFields;

  return [
    {
      label: groups[0],
      fields: [
        ['projectName', fields.projectName],
        ['summary', fields.summary],
        ['objectives', fields.objectives],
        ['targetAudience', fields.targetAudience],
      ],
    },
    {
      label: groups[1],
      fields: [
        ['scope', fields.scope],
        ['exclusions', fields.exclusions],
        ['functionality', fields.functionality],
        ['design', fields.design],
        ['content', fields.content],
      ],
    },
    {
      label: groups[2],
      fields: [
        ['responsibilities', fields.responsibilities],
        ['constraints', fields.constraints],
        ['timeline', fields.timeline],
        ['budget', fields.budget],
        ['successCriteria', fields.successCriteria],
      ],
    },
  ] as const satisfies ReadonlyArray<{
    label: string;
    fields: ReadonlyArray<BriefFieldDefinition>;
  }>;
};

export const createEditableBriefValues = (
  brief: ProjectBrief,
  language: ContentLanguage = 'english',
): EditableBriefValues =>
  Object.fromEntries(
    briefFieldDefinitions.map(([key]) => [
      key,
      brief[key].value.replaceAll(
        TO_BE_CONFIRMED,
        uiCopy[language].requirements.pendingValue,
      ),
    ]),
  ) as EditableBriefValues;

export const formatBriefForCopy = (
  brief: ProjectBrief,
  values: EditableBriefValues,
  language: ContentLanguage = 'english',
) => {
  const copy = documentCopy[language];
  const localizedDefinitions: ReadonlyArray<BriefFieldDefinition> =
    briefFieldGroupsFor(language).flatMap(
      ({ fields }) => fields as ReadonlyArray<BriefFieldDefinition>,
    );
  const fieldLabels = Object.fromEntries(localizedDefinitions) as Record<
    BriefFieldKey,
    string
  >;
  const parsedValues = Object.fromEntries(
    briefFieldDefinitions.map(([key]) => [
      key,
      parseBriefValue(brief[key], values[key]),
    ]),
  ) as Record<BriefFieldKey, ParsedBriefValue>;
  const seenConfirmedValues = new Set<string>();
  const documentSections: string[] = [];

  for (const section of briefDocumentSections) {
    const sectionValues = section.fields.flatMap((key) => {
      const value = parsedValues[key].confirmed;
      const comparisonValue = normalizeForComparison(value);

      if (
        comparisonValue.length === 0 ||
        seenConfirmedValues.has(comparisonValue)
      ) {
        return [];
      }

      seenConfirmedValues.add(comparisonValue);
      return [{ key, value }];
    });

    if (sectionValues.length === 0) {
      continue;
    }

    const showFieldLabels =
      ('showFieldLabels' in section && section.showFieldLabels === true) ||
      sectionValues.length > 1;
    const content = sectionValues
      .map(({ key, value }) =>
        showFieldLabels ? formatLabeledValue(fieldLabels[key], value) : value,
      )
      .join('\n\n');

    documentSections.push(`${copy.briefSections[section.heading]}\n${content}`);
  }

  const pendingDecisions = briefFieldDefinitions.flatMap(([key]) => {
    const parsedValue = parsedValues[key];

    if (!parsedValue.needsDecision) {
      return [];
    }

    const label = fieldLabels[key];
    return [
      parsedValue.unresolved.length === 0
        ? `- ${label}`
        : `- ${label}:\n${indentText(parsedValue.unresolved)}`,
    ];
  });

  if (pendingDecisions.length > 0) {
    documentSections.push(
      `${copy.briefSections.pending}\n${pendingDecisions.join('\n')}`,
    );
  }

  return [
    copy.briefTitle,
    ...documentSections.map((section, index) => `${index + 1}. ${section}`),
  ].join('\n\n');
};

export const formatDeliverablesForCopy = (
  deliverables: readonly EditableDeliverable[],
  language: ContentLanguage = 'english',
) => {
  const copy = documentCopy[language];
  const items = deliverables.flatMap((deliverable) => {
    const name = cleanText(deliverable.name);
    const description = cleanText(deliverable.description);

    if (name.length === 0 && description.length === 0) {
      return [];
    }

    const itemName = name.length > 0 ? name : description;
    const itemDescription =
      name.length === 0 ||
      normalizeForComparison(name) === normalizeForComparison(description)
        ? ''
        : description;

    return [
      {
        completed: deliverable.completed,
        description: itemDescription,
        name: itemName,
      },
    ];
  });

  if (items.length === 0) {
    return `${copy.deliverablesTitle}\n\n${copy.noDeliverables}`;
  }

  return [
    copy.deliverablesTitle,
    ...items.map(
      (item, index) =>
        `${index + 1}. [${item.completed ? 'x' : ' '}] ${item.name}${
          item.description.length === 0
            ? ''
            : `\n${indentText(item.description)}`
        }`,
    ),
  ].join('\n\n');
};

export const formatQuestionsForCopy = (
  questions: readonly EditableQuestion[],
  language: ContentLanguage = 'english',
) => {
  const copy = documentCopy[language];
  const priorityOrder = ['high', 'medium', 'low'] as const;
  const seenQuestions = new Set<string>();
  let questionNumber = 0;
  const groups = priorityOrder.flatMap((priority) => {
    const groupQuestions = questions.flatMap((question) => {
      const questionText = cleanText(question.question);
      const comparisonValue = normalizeForComparison(questionText);

      if (
        question.priority !== priority ||
        comparisonValue.length === 0 ||
        seenQuestions.has(comparisonValue)
      ) {
        return [];
      }

      seenQuestions.add(comparisonValue);
      questionNumber += 1;
      const answers = question.suggestedAnswers.flatMap((option) => {
        const label = cleanText(option.label);

        if (label.length === 0) {
          return [];
        }

        return [
          `  - ${label}${
            option.tradeoff === null ? '' : ` — ${cleanText(option.tradeoff)}`
          }`,
        ];
      });

      return [
        `${questionNumber}. ${questionText}${
          answers.length === 0 ? '' : `\n${answers.join('\n')}`
        }`,
      ];
    });

    return groupQuestions.length === 0
      ? []
      : [`${copy.questionGroups[priority]}\n${groupQuestions.join('\n\n')}`];
  });

  return groups.length === 0
    ? `${copy.questionsTitle}\n\n${copy.noQuestions}`
    : [copy.questionsTitle, ...groups].join('\n\n');
};
