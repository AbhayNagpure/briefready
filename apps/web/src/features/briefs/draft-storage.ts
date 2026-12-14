import { z } from 'zod';

import {
  analyzeResponseSchema,
  MAX_REQUEST_LENGTH,
} from '../../../../api/src/contracts/http/analyze.js';
import {
  acceptanceCriterionSchema,
  clarificationQuestionSchema,
  deliverableSchema,
  scopePriorityAssignmentSchema,
} from '../../../../api/src/contracts/http/brief.js';
import { clientAnswerHistorySchema } from '../../../../api/src/contracts/http/clarify.js';
import {
  contentLanguageSchema,
  identifierSchema,
} from '../../../../api/src/contracts/http/common.js';
import {
  interviewNextResponseSchema,
  interviewSnapshotSchema,
} from '../../../../api/src/contracts/http/interview.js';
import {
  readinessAssessmentSchema,
  readinessForAnalysisSchema,
} from '../../../../api/src/contracts/http/readiness.js';
import {
  scopeApprovalRequestSchema,
  scopeNegotiationForAnalysisSchema,
  scopeNegotiationSchema,
} from '../../../../api/src/contracts/http/scope-negotiation.js';

export const PROJECT_DRAFT_STORAGE_KEY = 'briefready-project-draft';
export const PROJECT_DRAFT_VERSION = 1 as const;

const requesterRoleSchema = z.enum(['freelancer', 'client']);
const themeSchema = z.enum(['dark', 'light']);
const proposalStatusSchema = z.enum(['draft', 'awaiting', 'agreed']);

const briefFieldKeySchema = z.enum([
  'projectName',
  'summary',
  'objectives',
  'targetAudience',
  'scope',
  'exclusions',
  'functionality',
  'design',
  'content',
  'responsibilities',
  'constraints',
  'timeline',
  'budget',
  'successCriteria',
]);

const editableBriefValuesSchema = z
  .object(
    Object.fromEntries(
      briefFieldKeySchema.options.map((key) => [key, z.string()]),
    ) as Record<(typeof briefFieldKeySchema.options)[number], z.ZodString>,
  )
  .strict();

const editableDeliverableSchema = deliverableSchema
  .omit({ name: true, description: true })
  .extend({
    name: z.string(),
    description: z.string(),
    completed: z.boolean(),
  })
  .strict();

const editableQuestionSchema = clarificationQuestionSchema
  .omit({ question: true })
  .extend({ question: z.string() })
  .strict();

const editableAcceptanceCriterionSchema = acceptanceCriterionSchema
  .omit({ statement: true })
  .extend({ statement: z.string().max(600) })
  .strict();

const uniqueArray = <T extends z.ZodType>(schema: T) =>
  z.array(schema).superRefine((values, context) => {
    const seen = new Set<unknown>();
    values.forEach((value, index) => {
      if (seen.has(value)) {
        context.addIssue({
          code: 'custom',
          message: 'Values must be unique',
          path: [index],
        });
      }
      seen.add(value);
    });
  });

export const editableAnalysisDraftSchema = z
  .object({
    briefValues: editableBriefValuesSchema,
    deliverables: z.array(editableDeliverableSchema),
    questions: z.array(editableQuestionSchema),
    editedBriefFields: uniqueArray(briefFieldKeySchema),
    editedDeliverableKeys: uniqueArray(z.string()),
    editedQuestionKeys: uniqueArray(z.string()),
  })
  .strict();

export const scopeNegotiationDraftSchema = z
  .object({
    selectedProposalId: identifierSchema,
    priorities: z.array(scopePriorityAssignmentSchema),
    status: proposalStatusSchema,
  })
  .strict();

const projectStateSchema = z
  .object({
    request: z.string().max(MAX_REQUEST_LENGTH),
    analysis: analyzeResponseSchema.nullable(),
    answerHistory: clientAnswerHistorySchema,
    interviewSnapshot: interviewSnapshotSchema.nullable(),
    editableAnalysis: editableAnalysisDraftSchema.nullable(),
    scopeNegotiation: scopeNegotiationSchema.nullable(),
    scopeDraft: scopeNegotiationDraftSchema.nullable(),
    readinessAssessment: readinessAssessmentSchema.nullable(),
    readinessCriteria: z.array(editableAcceptanceCriterionSchema).max(100),
    editedReadinessCriterionIds: uniqueArray(identifierSchema),
  })
  .strict()
  .superRefine((project, context) => {
    const { analysis } = project;
    if (analysis === null) {
      if (
        project.answerHistory.length > 0 ||
        project.interviewSnapshot !== null ||
        project.editableAnalysis !== null ||
        project.scopeNegotiation !== null ||
        project.scopeDraft !== null ||
        project.readinessAssessment !== null ||
        project.readinessCriteria.length > 0 ||
        project.editedReadinessCriterionIds.length > 0
      ) {
        context.addIssue({
          code: 'custom',
          message: 'Generated project state requires an analysis',
          path: ['analysis'],
        });
      }
      return;
    }

    if (analysis.originalRequest !== project.request) {
      context.addIssue({
        code: 'custom',
        message: 'Saved request must match the analysis',
        path: ['request'],
      });
    }

    if (
      project.interviewSnapshot !== null &&
      JSON.stringify(project.interviewSnapshot.answerHistory) !==
        JSON.stringify(project.answerHistory)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Saved answer history must match the interview snapshot',
        path: ['answerHistory'],
      });
    }
    if (
      project.interviewSnapshot !== null &&
      !interviewNextResponseSchema.safeParse({
        analysis,
        snapshot: project.interviewSnapshot,
      }).success
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Saved interview state does not match the analysis',
        path: ['interviewSnapshot'],
      });
    }

    if (project.scopeNegotiation !== null) {
      const negotiation = scopeNegotiationForAnalysisSchema.safeParse({
        analysis,
        negotiation: project.scopeNegotiation,
      });
      if (!negotiation.success) {
        context.addIssue({
          code: 'custom',
          message: 'Saved scope negotiation does not match the analysis',
          path: ['scopeNegotiation'],
        });
      }
    }

    if (project.scopeDraft !== null) {
      if (
        project.scopeDraft.status === 'agreed' &&
        analysis.scopeOverlay === undefined
      ) {
        context.addIssue({
          code: 'custom',
          message: 'Agreed scope must be recorded in the analysis',
          path: ['scopeDraft', 'status'],
        });
      }
      const proposal = project.scopeNegotiation?.proposals.find(
        ({ id }) => id === project.scopeDraft?.selectedProposalId,
      );
      if (project.scopeNegotiation === null || proposal === undefined) {
        context.addIssue({
          code: 'custom',
          message: 'Saved scope choices must reference an available proposal',
          path: ['scopeDraft', 'selectedProposalId'],
        });
      } else {
        const negotiation = {
          ...project.scopeNegotiation,
          proposals: project.scopeNegotiation.proposals.map((item) =>
            item.id === proposal.id
              ? { ...item, priorities: project.scopeDraft?.priorities ?? [] }
              : item,
          ),
        };
        if (
          !scopeApprovalRequestSchema.safeParse({
            analysis,
            negotiation,
            action: { type: 'approve', proposalId: proposal.id },
          }).success
        ) {
          context.addIssue({
            code: 'custom',
            message: 'Saved scope choices are invalid for this analysis',
            path: ['scopeDraft', 'priorities'],
          });
        }
      }
    }

    if (project.readinessAssessment !== null) {
      if (
        !readinessForAnalysisSchema.safeParse({
          analysis,
          assessment: project.readinessAssessment,
        }).success
      ) {
        context.addIssue({
          code: 'custom',
          message: 'Saved readiness assessment does not match the analysis',
          path: ['readinessAssessment'],
        });
      }

      const assessmentCriteriaById = new Map(
        project.readinessAssessment.acceptanceCriteria.map((criterion) => [
          criterion.id,
          criterion,
        ]),
      );
      project.readinessCriteria.forEach((criterion, index) => {
        if (
          assessmentCriteriaById.get(criterion.id)?.deliverableId !==
          criterion.deliverableId
        ) {
          context.addIssue({
            code: 'custom',
            message: 'Saved criterion must match the readiness assessment',
            path: ['readinessCriteria', index],
          });
        }
      });
      if (project.readinessCriteria.length !== assessmentCriteriaById.size) {
        context.addIssue({
          code: 'custom',
          message: 'Saved criteria must cover the readiness assessment',
          path: ['readinessCriteria'],
        });
      }
    }

    if (project.readinessAssessment === null) {
      if (project.readinessCriteria.length > 0) {
        context.addIssue({
          code: 'custom',
          message: 'Saved readiness criteria require a readiness assessment',
          path: ['readinessCriteria'],
        });
      }
      if (project.editedReadinessCriterionIds.length > 0) {
        context.addIssue({
          code: 'custom',
          message: 'Saved criterion edits require a readiness assessment',
          path: ['editedReadinessCriterionIds'],
        });
      }
    }

    const criterionIds = new Set(project.readinessCriteria.map(({ id }) => id));
    project.editedReadinessCriterionIds.forEach((id, index) => {
      if (!criterionIds.has(id)) {
        context.addIssue({
          code: 'custom',
          message: 'Edited criterion must reference a saved criterion',
          path: ['editedReadinessCriterionIds', index],
        });
      }
    });
  });

export const projectDraftSchema = z
  .object({
    version: z.literal(PROJECT_DRAFT_VERSION),
    preferences: z
      .object({
        language: contentLanguageSchema,
        theme: themeSchema,
        requesterRole: requesterRoleSchema,
      })
      .strict(),
    project: projectStateSchema,
  })
  .strict();

export type EditableAnalysisDraft = z.infer<typeof editableAnalysisDraftSchema>;
export type ScopeNegotiationDraft = z.infer<typeof scopeNegotiationDraftSchema>;
export type ProjectDraft = z.infer<typeof projectDraftSchema>;
export type RecoverableProjectState = ProjectDraft['project'];
export type ProjectDraftSaveStatus = 'error' | 'idle' | 'saved' | 'saving';

export const shouldWarnAboutUnsavedDraft = (
  status: ProjectDraftSaveStatus,
): boolean => status === 'saving' || status === 'error';

export const markScopeDraftAsSent = (
  draft: ScopeNegotiationDraft,
): ScopeNegotiationDraft => ({ ...draft, status: 'awaiting' });

type BrowserStorage = Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>;

const defaultStorage = (): BrowserStorage | null => {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

const sanitizePersistedDraft = (rawDraft: unknown): unknown => {
  if (
    typeof rawDraft !== 'object' ||
    rawDraft === null ||
    Array.isArray(rawDraft)
  ) {
    return rawDraft;
  }

  const record = rawDraft as Record<string, unknown>;
  const project = record.project;
  if (
    typeof project !== 'object' ||
    project === null ||
    Array.isArray(project)
  ) {
    return rawDraft;
  }

  const projectRecord = project as Record<string, unknown>;
  if (projectRecord.readinessAssessment !== null) {
    return rawDraft;
  }

  const hasStaleCriteria =
    Array.isArray(projectRecord.readinessCriteria) &&
    projectRecord.readinessCriteria.length > 0;
  const hasStaleEdits =
    Array.isArray(projectRecord.editedReadinessCriterionIds) &&
    projectRecord.editedReadinessCriterionIds.length > 0;
  if (!hasStaleCriteria && !hasStaleEdits) {
    return rawDraft;
  }

  return {
    ...record,
    project: {
      ...projectRecord,
      readinessCriteria: [],
      editedReadinessCriterionIds: [],
    },
  };
};

export const readProjectDraft = (
  storage: BrowserStorage | null = defaultStorage(),
): ProjectDraft | null => {
  if (storage === null) {
    return null;
  }

  try {
    const saved = storage.getItem(PROJECT_DRAFT_STORAGE_KEY);
    if (saved === null) {
      return null;
    }

    const parsed = projectDraftSchema.safeParse(
      sanitizePersistedDraft(JSON.parse(saved)),
    );
    if (parsed.success) {
      return parsed.data;
    }

    storage.removeItem(PROJECT_DRAFT_STORAGE_KEY);
    return null;
  } catch {
    try {
      storage.removeItem(PROJECT_DRAFT_STORAGE_KEY);
    } catch {
      // Storage can become unavailable between read and cleanup.
    }
    return null;
  }
};

export const saveProjectDraft = (
  draft: ProjectDraft,
  storage: BrowserStorage | null = defaultStorage(),
): boolean => {
  if (storage === null) {
    return false;
  }

  const validated = projectDraftSchema.safeParse(draft);
  if (!validated.success) {
    return false;
  }

  try {
    storage.setItem(PROJECT_DRAFT_STORAGE_KEY, JSON.stringify(validated.data));
    return true;
  } catch {
    return false;
  }
};

export const clearProjectDraft = (
  storage: BrowserStorage | null = defaultStorage(),
): boolean => {
  if (storage === null) {
    return false;
  }

  try {
    storage.removeItem(PROJECT_DRAFT_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
};
