import type { AnalyzeResponse } from '../../contracts/http/analyze.js';
import {
  briefFieldSchema,
  clarificationQuestionSchema,
  deliverableSchema,
  projectBriefSchema,
  type BriefField,
  type ClarificationPriority,
} from '../../contracts/http/brief.js';
import {
  TO_BE_CONFIRMED,
  type ContentLanguage,
} from '../../contracts/http/common.js';
import {
  requirementCategorySchema,
  requirementSchema,
  type Requirement,
  type RequirementCategory,
} from '../../contracts/http/requirements.js';
import {
  requirementCategoryLabelsFor,
  type EvidenceValidationResult,
} from './evidence-validation.service.js';
import type { SuggestedClarificationQuestion } from './requirement-extraction-response.schema.js';

const essentialDecisionCategories = [
  'project_overview',
  'scope',
  'functionality',
  'responsibilities',
  'success_criteria',
] as const satisfies readonly RequirementCategory[];

const deliverableCategories = new Set<RequirementCategory>([
  'project_overview',
  'scope',
  'functionality',
  'design',
  'technical',
]);

const questionDefinitions = {
  project_overview: {
    question: 'What are you asking us to build?',
    remainingQuestion: 'What else should we know about the project?',
    priority: 'high',
  },
  objectives: {
    question: 'What should this project help you achieve?',
    remainingQuestion: 'What other results should this project achieve?',
    priority: 'medium',
  },
  target_audience: {
    question: 'Who will use this?',
    remainingQuestion: 'What else should we know about the people using it?',
    priority: 'medium',
  },
  scope: {
    question: 'What work should be included?',
    remainingQuestion: 'What other work should be included?',
    priority: 'high',
  },
  functionality: {
    question: 'What must the finished project do?',
    remainingQuestion: 'What else must the finished project do?',
    priority: 'high',
  },
  content: {
    question: 'What content is needed?',
    remainingQuestion: 'What other content details need an answer?',
    priority: 'medium',
  },
  design: {
    question: 'What should it look and feel like?',
    remainingQuestion: 'What other design details need an answer?',
    priority: 'low',
  },
  technical: {
    question: 'Are any technical limits already decided?',
    remainingQuestion: 'What other technical limits are already decided?',
    priority: 'medium',
  },
  responsibilities: {
    question: 'Who will handle each part of the project?',
    remainingQuestion: 'Who will handle the work that is still unassigned?',
    priority: 'high',
  },
  timeline: {
    question: 'When do you need it?',
    remainingQuestion: 'Which other dates matter for delivery?',
    priority: 'high',
  },
  budget: {
    question: 'What budget have you set?',
    remainingQuestion: 'Are there any other budget limits?',
    priority: 'high',
  },
  constraints: {
    question: 'Are there any limits we should know?',
    remainingQuestion: 'Are there any other limits we should know?',
    priority: 'medium',
  },
  success_criteria: {
    question: 'How will you decide the finished work is ready?',
    remainingQuestion: 'What else must be true before you approve the work?',
    priority: 'high',
  },
} satisfies Record<
  RequirementCategory,
  {
    question: string;
    remainingQuestion: string;
    priority: ClarificationPriority;
  }
>;

const hinglishQuestionDefinitions = {
  project_overview: {
    question: 'Aap kya banana chahte hain?',
    remainingQuestion: 'Project ke baare mein aur kya decide karna hai?',
    priority: 'high',
  },
  objectives: {
    question: 'Is project se aap kya result chahte hain?',
    remainingQuestion: 'Project ke aur kaun se results decide karne hain?',
    priority: 'medium',
  },
  target_audience: {
    question: 'Is project ko kaun use karega?',
    remainingQuestion: 'Users ke baare mein aur kya decide karna hai?',
    priority: 'medium',
  },
  scope: {
    question: 'Project mein kaunsa kaam chahiye?',
    remainingQuestion: 'Project mein aur kaunsa kaam chahiye?',
    priority: 'high',
  },
  functionality: {
    question: 'Project mein kya-kya kaam karna chahiye?',
    remainingQuestion: 'Aur kaun se features chahiye?',
    priority: 'high',
  },
  content: {
    question: 'Project ke liye kaunsa content chahiye?',
    remainingQuestion: 'Content ke baare mein aur kya decide karna hai?',
    priority: 'medium',
  },
  design: {
    question: 'Aapko kaisa design chahiye?',
    remainingQuestion: 'Design ke baare mein aur kya decide karna hai?',
    priority: 'low',
  },
  technical: {
    question: 'Koi technical zaroorat ya limit hai?',
    remainingQuestion: 'Aur kaun si technical baat decide karni hai?',
    priority: 'medium',
  },
  responsibilities: {
    question: 'Project mein kaun kya karega?',
    remainingQuestion: 'Baaki kaam ki responsibility kiski hogi?',
    priority: 'high',
  },
  timeline: {
    question: 'Project kab tak chahiye?',
    remainingQuestion: 'Baaki delivery dates kya hongi?',
    priority: 'high',
  },
  budget: {
    question: 'Is project ka budget kitna hai?',
    remainingQuestion: 'Budget ki aur kaun si limit hai?',
    priority: 'high',
  },
  constraints: {
    question: 'Project ki koi aur limit hai?',
    remainingQuestion: 'Aur kaun si limits decide karni hain?',
    priority: 'medium',
  },
  success_criteria: {
    question: 'Kaam complete kab maana jayega?',
    remainingQuestion: 'Final approval ke liye aur kya check hoga?',
    priority: 'high',
  },
} satisfies Record<
  RequirementCategory,
  {
    question: string;
    remainingQuestion: string;
    priority: ClarificationPriority;
  }
>;

const whyItMatters = {
  english: {
    high: 'This answer can change the work, cost, deadline, or final approval.',
    medium: 'This answer helps plan the work correctly.',
    low: 'This answer helps match the final result to your preference.',
  },
  hinglish: {
    high: 'Is answer se kaam, cost, deadline, ya final approval badal sakta hai.',
    medium: 'Is answer se project ko sahi tarah plan karne mein help milegi.',
    low: 'Is answer se final result aapki pasand ke kareeb rahega.',
  },
} satisfies Record<ContentLanguage, Record<ClarificationPriority, string>>;

const briefSectionLabels = {
  english: {
    confirmed: 'Confirmed',
    unclear: 'Needs an answer',
    pending: 'Still open',
  },
  hinglish: {
    confirmed: 'Confirm ho chuka hai',
    unclear: 'Answer chahiye',
    pending: 'Abhi decide karna hai',
  },
} satisfies Record<
  ContentLanguage,
  { confirmed: string; unclear: string; pending: string }
>;

const priorityRank = {
  high: 0,
  medium: 1,
  low: 2,
} satisfies Record<ClarificationPriority, number>;

const createRequirementId = (usedIds: Set<string>): string => {
  let sequence = usedIds.size + 1;
  let id = `requirement-${sequence}`;

  while (usedIds.has(id)) {
    sequence += 1;
    id = `requirement-${sequence}`;
  }

  usedIds.add(id);
  return id;
};

const ensureEssentialDecisions = (
  requirements: readonly Requirement[],
  exclusionRequirementIds: ReadonlySet<string>,
  language: ContentLanguage,
): Requirement[] => {
  const result = [...requirements];
  const usedIds = new Set(result.map(({ id }) => id));

  for (const category of essentialDecisionCategories) {
    const categoryExists = result.some(
      (requirement) =>
        requirement.category === category &&
        !exclusionRequirementIds.has(requirement.id),
    );

    if (categoryExists) {
      continue;
    }

    result.push(
      requirementSchema.parse({
        id: createRequirementId(usedIds),
        category,
        label: requirementCategoryLabelsFor(language)[category],
        status: 'missing',
        value: TO_BE_CONFIRMED,
      }),
    );
  }

  return result;
};

const buildBriefField = (
  requirements: readonly Requirement[],
  categories: ReadonlySet<RequirementCategory>,
  language: ContentLanguage,
): BriefField => {
  const candidates = requirements.filter(({ category }) =>
    categories.has(category),
  );

  if (candidates.length === 0) {
    return briefFieldSchema.parse({
      status: 'missing',
      value: TO_BE_CONFIRMED,
    });
  }

  const confirmedValues = [
    ...new Set(
      candidates.flatMap((requirement) =>
        requirement.status === 'confirmed' ? [requirement.value] : [],
      ),
    ),
  ];
  const unclearValues = [
    ...new Set(
      candidates.flatMap((requirement) =>
        requirement.status === 'unclear' ? [requirement.value] : [],
      ),
    ),
  ];
  const hasUnresolved = candidates.some(({ status }) => status !== 'confirmed');
  const formatValues = (values: readonly string[]): string =>
    values.length === 1
      ? (values[0] ?? '')
      : values.map((value) => `- ${value}`).join('\n');

  if (!hasUnresolved) {
    return briefFieldSchema.parse({
      status: 'confirmed',
      value: formatValues(confirmedValues),
    });
  }

  if (confirmedValues.length === 0 && unclearValues.length === 0) {
    return briefFieldSchema.parse({
      status: 'missing',
      value: TO_BE_CONFIRMED,
    });
  }

  const sections: string[] = [];
  const labels = briefSectionLabels[language];

  if (confirmedValues.length > 0) {
    sections.push(
      `${labels.confirmed}:\n${confirmedValues.map((value) => `- ${value}`).join('\n')}`,
    );
  }

  if (unclearValues.length > 0) {
    sections.push(
      `${labels.unclear}:\n${unclearValues.map((value) => `- ${value}`).join('\n')}`,
    );
  }

  sections.push(`${labels.pending}: ${TO_BE_CONFIRMED}`);

  return briefFieldSchema.parse({
    status: 'unclear',
    value: sections.join('\n\n'),
  });
};

const createBrief = (
  requirements: readonly Requirement[],
  exclusionRequirementIds: ReadonlySet<string>,
  language: ContentLanguage,
) => {
  const positiveRequirements = requirements.filter(
    ({ id }) => !exclusionRequirementIds.has(id),
  );
  const exclusions = requirements.filter(({ id }) =>
    exclusionRequirementIds.has(id),
  );
  const categories = (...values: RequirementCategory[]) => new Set(values);

  return projectBriefSchema.parse({
    projectName: briefFieldSchema.parse({
      status: 'missing',
      value: TO_BE_CONFIRMED,
    }),
    summary: buildBriefField(
      positiveRequirements,
      categories('project_overview'),
      language,
    ),
    objectives: buildBriefField(
      positiveRequirements,
      categories('objectives'),
      language,
    ),
    targetAudience: buildBriefField(
      positiveRequirements,
      categories('target_audience'),
      language,
    ),
    // A confirmed project overview is a safe category-level fallback for
    // scope presentation when the extractor kept an implementation request
    // intact instead of splitting its concrete details into scope items.
    scope: buildBriefField(
      positiveRequirements,
      categories('scope', 'project_overview'),
      language,
    ),
    exclusions: buildBriefField(
      exclusions,
      new Set(requirementCategorySchema.options),
      language,
    ),
    functionality: buildBriefField(
      positiveRequirements,
      categories('functionality'),
      language,
    ),
    design: buildBriefField(
      positiveRequirements,
      categories('design'),
      language,
    ),
    content: buildBriefField(
      positiveRequirements,
      categories('content'),
      language,
    ),
    responsibilities: buildBriefField(
      positiveRequirements,
      categories('responsibilities'),
      language,
    ),
    constraints: buildBriefField(
      positiveRequirements,
      categories('constraints', 'technical'),
      language,
    ),
    timeline: buildBriefField(
      positiveRequirements,
      categories('timeline'),
      language,
    ),
    budget: buildBriefField(
      positiveRequirements,
      categories('budget'),
      language,
    ),
    successCriteria: buildBriefField(
      positiveRequirements,
      categories('success_criteria'),
      language,
    ),
  });
};

const createDeliverables = (
  requirements: readonly Requirement[],
  exclusionRequirementIds: ReadonlySet<string>,
) =>
  requirements
    .filter(
      (requirement) =>
        requirement.status === 'confirmed' &&
        deliverableCategories.has(requirement.category) &&
        !exclusionRequirementIds.has(requirement.id),
    )
    .map((requirement) => {
      const name = requirement.value
        .replace(/^(?:a|an|the)\s+/iu, '')
        .replace(/\s+(?:is|are)\s+required[.!]?$/iu, '')
        .replace(/[.!?]+$/u, '')
        .trim()
        .replace(/^./u, (firstCharacter) =>
          firstCharacter.toLocaleUpperCase('en-IN'),
        );

      return deliverableSchema.parse({
        id: `deliverable-${requirement.id.replace(/^requirement-/u, '')}`,
        name,
        description: requirement.value,
        requirementIds: [requirement.id],
      });
    });

type QuestionCandidate = SuggestedClarificationQuestion & {
  requirementIds: string[];
};

const deduplicateQuestions = (
  questions: readonly QuestionCandidate[],
): QuestionCandidate[] => {
  const questionsByText = new Map<string, QuestionCandidate>();

  for (const question of questions) {
    const key = question.question.trim().toLocaleLowerCase('en-IN');
    const existing = questionsByText.get(key);

    if (existing === undefined) {
      questionsByText.set(key, question);
      continue;
    }

    questionsByText.set(key, {
      ...existing,
      priority:
        priorityRank[question.priority] < priorityRank[existing.priority]
          ? question.priority
          : existing.priority,
      requirementIds: [
        ...new Set([...existing.requirementIds, ...question.requirementIds]),
      ],
    });
  }

  return [...questionsByText.values()];
};

const createClarificationQuestions = (
  requirements: readonly Requirement[],
  language: ContentLanguage,
  suggestions?: ReadonlyMap<string, SuggestedClarificationQuestion>,
) => {
  const definitions =
    language === 'hinglish' ? hinglishQuestionDefinitions : questionDefinitions;
  const questionCandidates: QuestionCandidate[] = [];
  const unsuggestedIdsByCategory = new Map<RequirementCategory, string[]>();

  for (const requirement of requirements) {
    if (requirement.status === 'confirmed') {
      continue;
    }

    const suggestion = suggestions?.get(requirement.id);
    if (suggestion !== undefined) {
      questionCandidates.push({
        ...suggestion,
        requirementIds: [requirement.id],
      });
      continue;
    }

    const ids = unsuggestedIdsByCategory.get(requirement.category) ?? [];
    ids.push(requirement.id);
    unsuggestedIdsByCategory.set(requirement.category, ids);
  }

  for (const [category, requirementIds] of unsuggestedIdsByCategory) {
    const hasConfirmedInformation = requirements.some(
      (requirement) =>
        requirement.status === 'confirmed' &&
        (requirement.category === category ||
          (category === 'scope' &&
            requirement.category === 'project_overview')),
    );
    const definition = definitions[category];

    questionCandidates.push({
      question: hasConfirmedInformation
        ? definition.remainingQuestion
        : definition.question,
      whyItMatters: whyItMatters[language][definition.priority],
      suggestedAnswers: [],
      priority: definition.priority,
      requirementIds,
    });
  }

  questionCandidates.sort(
    (left, right) => priorityRank[left.priority] - priorityRank[right.priority],
  );

  return deduplicateQuestions(questionCandidates).map((question, index) =>
    clarificationQuestionSchema.parse({
      id: `question-${index + 1}`,
      ...question,
    }),
  );
};

export const buildStructuredBrief = (
  {
    originalRequest,
    requirements: validatedRequirements,
    exclusionRequirementIds,
    clarificationSuggestions,
  }: EvidenceValidationResult,
  language: ContentLanguage = 'english',
): AnalyzeResponse => {
  const exclusionIds = new Set(exclusionRequirementIds);
  const requirements = ensureEssentialDecisions(
    validatedRequirements,
    exclusionIds,
    language,
  );

  return {
    language,
    originalRequest,
    brief: createBrief(requirements, exclusionIds, language),
    requirements,
    deliverables: createDeliverables(requirements, exclusionIds),
    clarificationQuestions: createClarificationQuestions(
      requirements,
      language,
      clarificationSuggestions,
    ),
  };
};
