import { z } from 'zod';

import {
  approvedScopeOverlaySchema,
  clarificationQuestionSchema,
  deliverableSchema,
  projectBriefSchema,
} from './brief.js';
import { contentLanguageSchema } from './common.js';
import { requirementSchema } from './requirements.js';

export const MAX_REQUEST_LENGTH = 30_000;

export const clientRequestSchema = z
  .string()
  .max(
    MAX_REQUEST_LENGTH,
    `Request must be ${MAX_REQUEST_LENGTH.toLocaleString('en-IN')} characters or fewer`,
  )
  .refine((request) => request.trim().length > 0, {
    message: 'Request must contain at least one non-whitespace character',
  });

export const analyzeRequestSchema = z
  .object({
    request: clientRequestSchema,
    language: contentLanguageSchema.default('english'),
  })
  .strict();

export const analyzeResponseSchema = z
  .object({
    language: contentLanguageSchema,
    originalRequest: clientRequestSchema,
    brief: projectBriefSchema,
    requirements: z.array(requirementSchema),
    deliverables: z.array(deliverableSchema),
    clarificationQuestions: z.array(clarificationQuestionSchema),
    scopeOverlay: approvedScopeOverlaySchema.optional(),
  })
  .strict()
  .superRefine((response, context) => {
    const requirementIds = new Set<string>();
    const confirmedRequirementIds = new Set<string>();
    const unresolvedRequirementIds = new Set<string>();
    const deliverableIds = new Set<string>();
    const clarificationQuestionIds = new Set<string>();

    response.requirements.forEach((requirement, index) => {
      if (requirementIds.has(requirement.id)) {
        context.addIssue({
          code: 'custom',
          message: 'Requirement IDs must be unique',
          path: ['requirements', index, 'id'],
        });
      }

      requirementIds.add(requirement.id);

      if (requirement.status === 'confirmed') {
        confirmedRequirementIds.add(requirement.id);
      } else {
        unresolvedRequirementIds.add(requirement.id);
      }
    });

    response.deliverables.forEach((deliverable, deliverableIndex) => {
      if (deliverableIds.has(deliverable.id)) {
        context.addIssue({
          code: 'custom',
          message: 'Deliverable IDs must be unique',
          path: ['deliverables', deliverableIndex, 'id'],
        });
      }

      deliverableIds.add(deliverable.id);

      deliverable.requirementIds.forEach((requirementId, requirementIndex) => {
        if (!confirmedRequirementIds.has(requirementId)) {
          context.addIssue({
            code: 'custom',
            message: 'Deliverables must reference a confirmed requirement',
            path: [
              'deliverables',
              deliverableIndex,
              'requirementIds',
              requirementIndex,
            ],
          });
        }
      });
    });

    response.clarificationQuestions.forEach((question, questionIndex) => {
      if (clarificationQuestionIds.has(question.id)) {
        context.addIssue({
          code: 'custom',
          message: 'Clarification question IDs must be unique',
          path: ['clarificationQuestions', questionIndex, 'id'],
        });
      }

      clarificationQuestionIds.add(question.id);

      question.requirementIds.forEach((requirementId, requirementIndex) => {
        if (!unresolvedRequirementIds.has(requirementId)) {
          context.addIssue({
            code: 'custom',
            message:
              'Clarification questions must reference an unresolved requirement',
            path: [
              'clarificationQuestions',
              questionIndex,
              'requirementIds',
              requirementIndex,
            ],
          });
        }
      });
    });

    if (response.scopeOverlay !== undefined) {
      const negotiableRequirementIds = new Set(
        response.deliverables.flatMap(({ requirementIds }) => requirementIds),
      );
      const assignedRequirementIds = new Set(
        response.scopeOverlay.priorities.map(
          ({ requirementId }) => requirementId,
        ),
      );

      response.scopeOverlay.priorities.forEach(
        ({ requirementId }, assignmentIndex) => {
          if (!negotiableRequirementIds.has(requirementId)) {
            context.addIssue({
              code: 'custom',
              message:
                'Scope priorities must reference deliverable-backed confirmed requirements',
              path: [
                'scopeOverlay',
                'priorities',
                assignmentIndex,
                'requirementId',
              ],
            });
          }
        },
      );

      for (const requirementId of negotiableRequirementIds) {
        if (!assignedRequirementIds.has(requirementId)) {
          context.addIssue({
            code: 'custom',
            message:
              'Scope priorities must cover every deliverable-backed requirement',
            path: ['scopeOverlay', 'priorities'],
          });
        }
      }
    }
  });

export type AnalyzeRequest = z.infer<typeof analyzeRequestSchema>;
export type AnalyzeResponse = z.infer<typeof analyzeResponseSchema>;
