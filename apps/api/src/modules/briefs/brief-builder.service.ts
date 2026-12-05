import type { AnalyzeResponse } from '../../contracts/http/analyze.js';
import {
  briefFieldSchema,
  clarificationQuestionSchema,
  deliverableSchema,
  projectBriefSchema,
  type BriefField,
  type ClarificationPriority,
} from '../../contracts/http/brief.js';
import { TO_BE_CONFIRMED } from '../../contracts/http/common.js';
import {
  requirementCategorySchema,
  requirementSchema,
  type Requirement,
  type RequirementCategory,
} from '../../contracts/http/requirements.js';
import {
  requirementCategoryLabels,
  type EvidenceValidationResult,
} from './evidence-validation.service.js';

const essentialDecisionCategories = [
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
    question: 'What project overview should the brief use?',
    remainingQuestion:
      'What remaining project overview details must be confirmed?',
    priority: 'low',
  },
  objectives: {
    question: 'What outcomes should the project achieve?',
    remainingQuestion:
      'Beyond the confirmed outcomes, what additional outcomes must be defined?',
    priority: 'medium',
  },
  target_audience: {
    question: 'Who is the intended audience?',
    remainingQuestion:
      'Beyond the confirmed audience, which additional audience details must be defined?',
    priority: 'medium',
  },
  scope: {
    question: 'What pages or other scope items are required?',
    remainingQuestion:
      'Beyond the confirmed project description, what additional pages or scope items are required?',
    priority: 'high',
  },
  functionality: {
    question: 'What functionality must the solution provide?',
    remainingQuestion:
      'Beyond the confirmed functionality, what additional functionality is required?',
    priority: 'high',
  },
  content: {
    question: 'What content requirements must be defined?',
    remainingQuestion:
      'Beyond the confirmed content requirements, what remaining content decisions must be defined?',
    priority: 'medium',
  },
  design: {
    question: 'What design direction must be confirmed?',
    remainingQuestion:
      'Beyond the confirmed design decisions, what remaining design direction must be confirmed?',
    priority: 'low',
  },
  technical: {
    question: 'What technical decisions or constraints must be confirmed?',
    remainingQuestion:
      'Beyond the confirmed technical decisions, what remaining technical details must be confirmed?',
    priority: 'medium',
  },
  responsibilities: {
    question: 'How should project responsibilities be divided?',
    remainingQuestion:
      'Beyond the confirmed responsibilities, how should the remaining responsibilities be divided?',
    priority: 'high',
  },
  timeline: {
    question: 'What delivery date or timeline is required?',
    remainingQuestion:
      'Beyond the confirmed timeline, what remaining delivery dates must be defined?',
    priority: 'high',
  },
  budget: {
    question: 'What budget or budget range is approved?',
    remainingQuestion:
      'Beyond the confirmed budget, what remaining budget constraints must be defined?',
    priority: 'high',
  },
  constraints: {
    question: 'What project constraints must be confirmed?',
    remainingQuestion:
      'Beyond the confirmed constraints, what remaining constraints must be defined?',
    priority: 'medium',
  },
  success_criteria: {
    question: 'What acceptance criteria will define successful delivery?',
    remainingQuestion:
      'Beyond the confirmed success criteria, what additional acceptance criteria are required?',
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
        label: requirementCategoryLabels[category],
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

  if (confirmedValues.length > 0) {
    sections.push(
      `Confirmed:\n${confirmedValues.map((value) => `- ${value}`).join('\n')}`,
    );
  }

  if (unclearValues.length > 0) {
    sections.push(
      `Needs clarification:\n${unclearValues.map((value) => `- ${value}`).join('\n')}`,
    );
  }

  sections.push(`Pending: ${TO_BE_CONFIRMED}`);

  return briefFieldSchema.parse({
    status: 'unclear',
    value: sections.join('\n\n'),
  });
};

const createBrief = (
  requirements: readonly Requirement[],
  exclusionRequirementIds: ReadonlySet<string>,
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
    ),
    objectives: buildBriefField(positiveRequirements, categories('objectives')),
    targetAudience: buildBriefField(
      positiveRequirements,
      categories('target_audience'),
    ),
    // A confirmed project overview is a safe category-level fallback for
    // scope presentation when the extractor kept an implementation request
    // intact instead of splitting its concrete details into scope items.
    scope: buildBriefField(
      positiveRequirements,
      categories('scope', 'project_overview'),
    ),
    exclusions: buildBriefField(
      exclusions,
      new Set(requirementCategorySchema.options),
    ),
    functionality: buildBriefField(
      positiveRequirements,
      categories('functionality'),
    ),
    design: buildBriefField(positiveRequirements, categories('design')),
    content: buildBriefField(positiveRequirements, categories('content')),
    responsibilities: buildBriefField(
      positiveRequirements,
      categories('responsibilities'),
    ),
    constraints: buildBriefField(
      positiveRequirements,
      categories('constraints', 'technical'),
    ),
    timeline: buildBriefField(positiveRequirements, categories('timeline')),
    budget: buildBriefField(positiveRequirements, categories('budget')),
    successCriteria: buildBriefField(
      positiveRequirements,
      categories('success_criteria'),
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
    .map((requirement, index) =>
      deliverableSchema.parse({
        id: `deliverable-${index + 1}`,
        name: requirement.label,
        description: requirement.value,
        requirementIds: [requirement.id],
      }),
    );

const createClarificationQuestions = (requirements: readonly Requirement[]) => {
  const requirementIdsByCategory = new Map<RequirementCategory, string[]>();

  for (const requirement of requirements) {
    if (requirement.status === 'confirmed') {
      continue;
    }

    const requirementIds =
      requirementIdsByCategory.get(requirement.category) ?? [];
    requirementIds.push(requirement.id);
    requirementIdsByCategory.set(requirement.category, requirementIds);
  }

  const pendingQuestions = requirementCategorySchema.options
    .flatMap((category) => {
      const requirementIds = requirementIdsByCategory.get(category);

      if (requirementIds === undefined) {
        return [];
      }

      const hasConfirmedInformation = requirements.some(
        (requirement) =>
          requirement.status === 'confirmed' &&
          (requirement.category === category ||
            (category === 'scope' &&
              requirement.category === 'project_overview')),
      );
      const definition = questionDefinitions[category];

      return [
        {
          question: hasConfirmedInformation
            ? definition.remainingQuestion
            : definition.question,
          priority: definition.priority,
          category,
          requirementIds,
        },
      ];
    })
    .sort(
      (left, right) =>
        priorityRank[left.priority] - priorityRank[right.priority],
    );
  const questionsByText = new Map<
    string,
    { priority: ClarificationPriority; requirementIds: string[] }
  >();

  for (const { question, priority, requirementIds } of pendingQuestions) {
    const existingQuestion = questionsByText.get(question);

    if (existingQuestion === undefined) {
      questionsByText.set(question, { priority, requirementIds });
      continue;
    }

    questionsByText.set(question, {
      priority:
        priorityRank[priority] < priorityRank[existingQuestion.priority]
          ? priority
          : existingQuestion.priority,
      requirementIds: [
        ...new Set([...existingQuestion.requirementIds, ...requirementIds]),
      ],
    });
  }

  return [...questionsByText].map(
    ([question, { priority, requirementIds }], index) =>
      clarificationQuestionSchema.parse({
        id: `question-${index + 1}`,
        question,
        priority,
        requirementIds,
      }),
  );
};

export const buildStructuredBrief = ({
  originalRequest,
  requirements: validatedRequirements,
  exclusionRequirementIds,
}: EvidenceValidationResult): AnalyzeResponse => {
  const exclusionIds = new Set(exclusionRequirementIds);
  const requirements = ensureEssentialDecisions(
    validatedRequirements,
    exclusionIds,
  );

  return {
    originalRequest,
    brief: createBrief(requirements, exclusionIds),
    requirements,
    deliverables: createDeliverables(requirements, exclusionIds),
    clarificationQuestions: createClarificationQuestions(requirements),
  };
};
