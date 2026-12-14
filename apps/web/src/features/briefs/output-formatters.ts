import type {
  AnalyzeResponse,
  ClarificationQuestion,
  Deliverable,
  ProjectBrief,
  ReadinessAssessment,
  ReadinessApprovalRequest,
  ScopeNegotiation,
} from '../../lib/briefs-api';
import { TO_BE_CONFIRMED } from '../../lib/briefs-api';
import { uiCopy, type ContentLanguage } from '../../lib/language';

export type BriefFieldKey = keyof ProjectBrief;
type BriefFieldDefinition = readonly [BriefFieldKey, string];

const briefFieldGroupKeys = [
  {
    labelIndex: 0,
    fields: ['projectName', 'summary', 'objectives', 'targetAudience'],
  },
  {
    labelIndex: 1,
    fields: ['scope', 'exclusions', 'functionality', 'design', 'content'],
  },
  {
    labelIndex: 2,
    fields: [
      'responsibilities',
      'constraints',
      'timeline',
      'budget',
      'successCriteria',
    ],
  },
] as const satisfies ReadonlyArray<{
  labelIndex: 0 | 1 | 2;
  fields: readonly BriefFieldKey[];
}>;

export const briefFieldDefinitions: ReadonlyArray<BriefFieldDefinition> =
  briefFieldGroupKeys.flatMap(({ fields }) =>
    fields.map((key) => [key, uiCopy.english.briefFields.fields[key]] as const),
  );

export type EditableBriefValues = Record<BriefFieldKey, string>;
export type EditableDeliverable = Deliverable & { completed: boolean };
export type EditableQuestion = ClarificationQuestion;
export type EditableBriefFieldStatus =
  ProjectBrief[BriefFieldKey]['status'] | 'edited' | 'incomplete';

type ScopeProposal = ScopeNegotiation['proposals'][number];
export type ScopePriorityAssignments = ScopeProposal['priorities'];

type BriefDocumentSection = {
  fields: readonly BriefFieldKey[];
  heading: keyof (typeof documentCopy)['english']['briefSections'];
  showFieldLabels?: boolean;
};

const documentCopy = {
  english: {
    briefTitle: 'Project Brief',
    deliverablesTitle: 'Work to Complete',
    questionsTitle: 'Client Questions',
    noDeliverables: 'No confirmed work yet.',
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

const briefDocumentSections: readonly BriefDocumentSection[] = [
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
];

const generatedValueHeadings = {
  confirmed: new Set(['Confirmed:', 'Confirm ho chuka hai:']),
  scopeBuckets: new Set([
    'Essential:',
    'Optional:',
    'Deferred:',
    'Zaroori:',
    'Baad mein:',
  ]),
  unresolved: new Set([
    'Needs an answer:',
    'Answer chahiye:',
    'Open decisions:',
  ]),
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

export const editableBriefFieldStatus = (
  canonicalStatus: ProjectBrief[BriefFieldKey]['status'],
  value: string,
  wasEdited: boolean,
): EditableBriefFieldStatus => {
  const cleanedValue = cleanText(value);

  if (cleanedValue.length === 0 || isPendingPlaceholder(cleanedValue)) {
    return wasEdited || canonicalStatus === 'confirmed'
      ? 'incomplete'
      : canonicalStatus;
  }

  return wasEdited ? 'edited' : canonicalStatus;
};

type ParsedBriefValue = {
  confirmed: string;
  unresolved: string;
  needsDecision: boolean;
};

const negotiationDocumentCopy = {
  english: {
    title: 'Proposed Work Plan',
    original: 'Originally Requested Work',
    proposed: 'Proposed Work',
    essential: uiCopy.english.negotiation.essential,
    optional: uiCopy.english.negotiation.optional,
    deferred: uiCopy.english.negotiation.deferred,
    tradeoffs: 'Trade-offs',
    benefit: 'Benefit',
    compromise: 'Compromise',
    none: 'None',
    status: {
      draft: 'Status: Draft',
      awaiting: 'Status: Awaiting Client Approval',
      agreed: 'Status: Agreed',
    },
    closing: 'Please review this work plan and confirm if we should go ahead.',
  },
  hinglish: {
    title: 'Kaam ka Proposed Plan',
    original: 'Pehle Maanga Gaya Kaam',
    proposed: 'Proposed Kaam',
    essential: uiCopy.hinglish.negotiation.essential,
    optional: uiCopy.hinglish.negotiation.optional,
    deferred: uiCopy.hinglish.negotiation.deferred,
    tradeoffs: 'Faayde aur Compromises',
    benefit: 'Faayda',
    compromise: 'Compromise',
    none: 'Koi item nahi',
    status: {
      draft: 'Status: Draft',
      awaiting: 'Status: Client Approval ka Wait Hai',
      agreed: 'Status: Agreed',
    },
    closing: 'Kaam ka plan check karke batayein ki hum aage badh sakte hain.',
  },
} as const;

const acceptanceDocumentCopy = {
  english: {
    title: 'Project Completion Checklist',
    status: 'Status',
    statuses: {
      blocked: 'Decisions needed before starting',
      needs_acceptance_review: 'Completion checklist needs approval',
      ready_to_start: 'Ready to start',
    },
    criteria: uiCopy.english.readiness.criteria,
    blockers: 'Decisions Needed Before Starting',
    otherDecisions: 'Other Open Decisions',
    noCriteria: 'No completion checks are available yet.',
    note: 'This checklist records agreed completion checks. It is not a delivery or feasibility guarantee.',
  },
  hinglish: {
    title: 'Kaam Poora Hone ki Checklist',
    status: 'Status',
    statuses: {
      blocked: 'Shuru karne se pehle decisions chahiye',
      needs_acceptance_review: 'Kaam poora hone ki checklist approve karein',
      ready_to_start: 'Start karne ke liye ready',
    },
    criteria: uiCopy.hinglish.readiness.criteria,
    blockers: 'Shuru Karne Se Pehle Tay Karein',
    otherDecisions: 'Baaki Open Decisions',
    noCriteria: 'Abhi kaam poora hone ke checks available nahi hain.',
    note: 'Yeh checklist agreed completion checks record karti hai. Yeh delivery ya feasibility guarantee nahi hai.',
  },
} as const;

const parseBriefValue = (
  field: ProjectBrief[BriefFieldKey],
  rawValue: string,
): ParsedBriefValue => {
  const value = cleanText(rawValue);

  if (value.length === 0) {
    return {
      confirmed: '',
      unresolved: '',
      needsDecision: true,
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

    if (generatedValueHeadings.scopeBuckets.has(trimmedLine)) {
      mode = 'confirmed';
      foundGeneratedStructure = true;
      confirmedLines.push(line);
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
    const unresolved = cleanLines(unresolvedLines);

    return {
      confirmed: cleanLines([...unclassifiedLines, ...confirmedLines]),
      unresolved,
      needsDecision: foundPendingPlaceholder || unresolved.length > 0,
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

const formatLabeledValue = (label: string, value: string): string => {
  const normalizedLabel = normalizeForComparison(label);
  const normalizedValue = normalizeForComparison(value);

  if (
    normalizedValue === normalizedLabel ||
    normalizedValue.startsWith(`${normalizedLabel}:`) ||
    normalizedValue.startsWith(`${normalizedLabel} `)
  ) {
    return value;
  }

  return value.includes('\n') || value.startsWith('- ')
    ? `${label}:\n${value}`
    : `${label}: ${value}`;
};

const indentText = (value: string): string =>
  value
    .split('\n')
    .map((line) => (line.length === 0 ? '' : `  ${line}`))
    .join('\n');

export const briefFieldGroupsFor = (language: ContentLanguage) => {
  const { fields, groups } = uiCopy[language].briefFields;

  return briefFieldGroupKeys.map(({ fields: fieldKeys, labelIndex }) => ({
    label: groups[labelIndex],
    fields: fieldKeys.map((key) => [key, fields[key]] as const),
  })) satisfies ReadonlyArray<{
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
      section.showFieldLabels === true || sectionValues.length > 1;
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

export const formatScopeProposalForCopy = (
  analysis: AnalyzeResponse,
  proposal: ScopeProposal,
  priorities: ScopePriorityAssignments,
  language: ContentLanguage = 'english',
  deliverables: readonly Pick<
    EditableDeliverable,
    'description' | 'name' | 'requirementIds'
  >[] = analysis.deliverables,
  status: 'agreed' | 'awaiting' | 'draft' = 'draft',
): string => {
  const copy = negotiationDocumentCopy[language];
  const prioritiesByRequirementId = new Map(
    priorities.map(({ priority, requirementId }) => [requirementId, priority]),
  );
  const originalScope = analysis.deliverables.map((deliverable) => {
    const name = cleanText(deliverable.name);
    const description = cleanText(deliverable.description);
    return normalizeForComparison(name) === normalizeForComparison(description)
      ? `- ${name}`
      : `- ${name}\n${indentText(description)}`;
  });
  const proposedScope = (['essential', 'optional', 'deferred'] as const).map(
    (priority) => {
      const values = deliverables.flatMap((deliverable) => {
        const deliverablePriority = deliverable.requirementIds
          .map((requirementId) => prioritiesByRequirementId.get(requirementId))
          .find((value) => value !== undefined);

        if (deliverablePriority !== priority) {
          return [];
        }

        const name = cleanText(deliverable.name);
        const description = cleanText(deliverable.description);
        return [
          normalizeForComparison(name) === normalizeForComparison(description)
            ? `- ${name}`
            : `- ${name}\n${indentText(description)}`,
        ];
      });

      return `${copy[priority]}\n${values.length === 0 ? copy.none : values.join('\n')}`;
    },
  );
  const tradeoffs = proposal.tradeoffs.map(
    ({ benefit, compromise }, index) =>
      `${index + 1}. ${copy.benefit}: ${cleanText(benefit)}\n   ${copy.compromise}: ${cleanText(compromise)}`,
  );

  return [
    copy.title,
    `${cleanText(proposal.title)}\n${cleanText(proposal.summary)}`,
    `${copy.original}\n${originalScope.join('\n')}`,
    `${copy.proposed}\n\n${proposedScope.join('\n\n')}`,
    `${copy.tradeoffs}\n${tradeoffs.join('\n\n')}`,
    copy.status[status],
    copy.closing,
  ].join('\n\n');
};

export const formatAcceptanceChecklistForCopy = (
  analysis: AnalyzeResponse,
  assessment: ReadinessAssessment,
  criteria: readonly ReadinessApprovalRequest['criteria'][number][],
  language: ContentLanguage = 'english',
  deliverables: readonly Pick<
    EditableDeliverable,
    'description' | 'id' | 'name' | 'requirementIds'
  >[] = analysis.deliverables,
  criteriaApproved = assessment.acceptanceCriteriaApproved,
): string => {
  const copy = acceptanceDocumentCopy[language];
  const priorities = new Map(
    analysis.scopeOverlay?.priorities.map(({ priority, requirementId }) => [
      requirementId,
      priority,
    ]) ?? [],
  );
  const inScopeDeliverables = deliverables.filter(
    (deliverable) =>
      !(
        deliverable.requirementIds.length > 0 &&
        deliverable.requirementIds.every(
          (requirementId) => priorities.get(requirementId) === 'deferred',
        )
      ),
  );
  const criteriaByDeliverable = new Map<string, string[]>();
  criteria.forEach(({ deliverableId, statement }) => {
    const values = criteriaByDeliverable.get(deliverableId) ?? [];
    values.push(cleanText(statement));
    criteriaByDeliverable.set(deliverableId, values);
  });
  const deliverableSections = inScopeDeliverables.flatMap(
    (deliverable, index) => {
      const statements = criteriaByDeliverable.get(deliverable.id) ?? [];
      if (statements.length === 0) {
        return [];
      }

      return [
        `${index + 1}. ${cleanText(deliverable.name)}\n${statements
          .map((statement) => `   [ ] ${statement}`)
          .join('\n')}`,
      ];
    },
  );
  const requirementById = new Map(
    analysis.requirements.map((requirement) => [requirement.id, requirement]),
  );
  const openDecisionLines = (
    classification: ReadinessAssessment['unresolvedDecisions'][number]['classification'],
  ) =>
    assessment.unresolvedDecisions.flatMap((decision) => {
      const requirement = requirementById.get(decision.requirementId);
      return decision.classification === classification &&
        requirement !== undefined
        ? [`- ${cleanText(requirement.label)}: ${cleanText(requirement.value)}`]
        : [];
    });
  const blockers = openDecisionLines('blocking');
  const nonBlocking = openDecisionLines('non_blocking');
  const status =
    blockers.length > 0
      ? 'blocked'
      : criteriaApproved
        ? 'ready_to_start'
        : 'needs_acceptance_review';
  const sections = [
    copy.title,
    `${copy.status}: ${copy.statuses[status]}`,
    `${copy.criteria}\n${
      deliverableSections.length === 0
        ? copy.noCriteria
        : deliverableSections.join('\n\n')
    }`,
  ];

  if (blockers.length > 0) {
    sections.push(`${copy.blockers}\n${blockers.join('\n')}`);
  }
  if (nonBlocking.length > 0) {
    sections.push(`${copy.otherDecisions}\n${nonBlocking.join('\n')}`);
  }
  sections.push(copy.note);

  return sections.join('\n\n');
};
