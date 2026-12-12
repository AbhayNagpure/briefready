import { z } from 'zod';

import { analyzeResponseSchema, type AnalyzeResponse } from './analyze.js';
import {
  scopeAnalysisFingerprintSchema,
  scopePriorityAssignmentSchema,
} from './brief.js';
import { identifierSchema, nonWhitespaceStringSchema } from './common.js';

export const scopeConflictDriverSchema = z.enum([
  'scope',
  'budget',
  'deadline',
  'constraint',
]);

const uniqueStringArray = <Schema extends z.ZodType<string>>(
  schema: Schema,
  message: string,
) =>
  z.array(schema).superRefine((values, context) => {
    const seen = new Set<string>();
    values.forEach((value, index) => {
      if (seen.has(value)) {
        context.addIssue({ code: 'custom', message, path: [index] });
      }
      seen.add(value);
    });
  });

export const missingScopeInformationSchema = z
  .object({
    id: identifierSchema,
    type: z.literal('missing_information'),
    field: z.enum(['budget', 'deadline']),
    status: z.enum(['missing', 'unclear']),
  })
  .strict();

export const potentialScopeConflictSchema = z
  .object({
    id: identifierSchema,
    type: z.literal('potential_conflict'),
    drivers: uniqueStringArray(
      scopeConflictDriverSchema,
      'Conflict drivers must be unique',
    )
      .min(2)
      .max(4),
    summary: nonWhitespaceStringSchema,
    requirementIds: uniqueStringArray(
      identifierSchema,
      'Conflict requirement IDs must be unique',
    ).min(1),
  })
  .strict();

export const scopeNegotiationFindingSchema = z.discriminatedUnion('type', [
  missingScopeInformationSchema,
  potentialScopeConflictSchema,
]);

export const scopeTradeoffSchema = z
  .object({
    benefit: nonWhitespaceStringSchema,
    compromise: nonWhitespaceStringSchema,
  })
  .strict();

export const scopeNegotiationProposalSchema = z
  .object({
    id: identifierSchema,
    title: nonWhitespaceStringSchema,
    summary: nonWhitespaceStringSchema,
    priorities: z.array(scopePriorityAssignmentSchema),
    tradeoffs: z.array(scopeTradeoffSchema).min(1).max(4),
  })
  .strict()
  .superRefine((proposal, context) => {
    const requirementIds = new Set<string>();
    proposal.priorities.forEach(({ requirementId }, index) => {
      if (requirementIds.has(requirementId)) {
        context.addIssue({
          code: 'custom',
          message: 'Proposal priority requirement IDs must be unique',
          path: ['priorities', index, 'requirementId'],
        });
      }
      requirementIds.add(requirementId);
    });
  });

export const scopeNegotiationSchema = z
  .object({
    analysisFingerprint: scopeAnalysisFingerprintSchema,
    findings: z.array(scopeNegotiationFindingSchema),
    proposals: z.array(scopeNegotiationProposalSchema).min(1).max(3),
  })
  .strict()
  .superRefine((negotiation, context) => {
    const findingIds = new Set<string>();
    negotiation.findings.forEach(({ id }, index) => {
      if (findingIds.has(id)) {
        context.addIssue({
          code: 'custom',
          message: 'Finding IDs must be unique',
          path: ['findings', index, 'id'],
        });
      }
      findingIds.add(id);
    });

    const proposalIds = new Set<string>();
    negotiation.proposals.forEach(({ id }, index) => {
      if (proposalIds.has(id)) {
        context.addIssue({
          code: 'custom',
          message: 'Proposal IDs must be unique',
          path: ['proposals', index, 'id'],
        });
      }
      proposalIds.add(id);
    });
  });

const negotiableRequirementIds = (analysis: AnalyzeResponse): Set<string> =>
  new Set(
    analysis.deliverables.flatMap(({ requirementIds }) => requirementIds),
  );

const addProposalReferenceIssues = (
  analysis: AnalyzeResponse,
  negotiation: z.infer<typeof scopeNegotiationSchema>,
  context: z.RefinementCtx,
): void => {
  const requirementIds = new Set(analysis.requirements.map(({ id }) => id));
  const negotiableIds = negotiableRequirementIds(analysis);

  negotiation.findings.forEach((finding, findingIndex) => {
    if (finding.type !== 'potential_conflict') {
      return;
    }
    finding.requirementIds.forEach((requirementId, requirementIndex) => {
      if (!requirementIds.has(requirementId)) {
        context.addIssue({
          code: 'custom',
          message: 'Conflict must reference a known requirement',
          path: [
            'negotiation',
            'findings',
            findingIndex,
            'requirementIds',
            requirementIndex,
          ],
        });
      }
    });
  });

  negotiation.proposals.forEach((proposal, proposalIndex) => {
    const assignedIds = new Set(
      proposal.priorities.map(({ requirementId }) => requirementId),
    );
    proposal.priorities.forEach(({ requirementId }, priorityIndex) => {
      if (!negotiableIds.has(requirementId)) {
        context.addIssue({
          code: 'custom',
          message:
            'Proposal priorities must reference deliverable-backed confirmed requirements',
          path: [
            'negotiation',
            'proposals',
            proposalIndex,
            'priorities',
            priorityIndex,
            'requirementId',
          ],
        });
      }
    });
    for (const requirementId of negotiableIds) {
      if (!assignedIds.has(requirementId)) {
        context.addIssue({
          code: 'custom',
          message:
            'Every proposal must prioritize every deliverable-backed requirement',
          path: ['negotiation', 'proposals', proposalIndex, 'priorities'],
        });
      }
    }
  });
};

export const scopeNegotiationRequestSchema = z
  .object({ analysis: analyzeResponseSchema })
  .strict();

export const scopeNegotiationResponseSchema = scopeNegotiationSchema;

export const scopeNegotiationForAnalysisSchema = z
  .object({
    analysis: analyzeResponseSchema,
    negotiation: scopeNegotiationSchema,
  })
  .strict()
  .superRefine(({ analysis, negotiation }, context) => {
    addProposalReferenceIssues(analysis, negotiation, context);
  });

export const scopeApprovalRequestSchema = z
  .object({
    analysis: analyzeResponseSchema,
    negotiation: scopeNegotiationSchema,
    action: z
      .object({
        type: z.literal('approve'),
        proposalId: identifierSchema,
      })
      .strict(),
  })
  .strict()
  .superRefine((request, context) => {
    addProposalReferenceIssues(request.analysis, request.negotiation, context);
    if (
      !request.negotiation.proposals.some(
        ({ id }) => id === request.action.proposalId,
      )
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Approval must reference an available proposal',
        path: ['action', 'proposalId'],
      });
    }
  });

export const scopeApprovalResponseSchema = z
  .object({ analysis: analyzeResponseSchema })
  .strict();

export type ScopeConflictDriver = z.infer<typeof scopeConflictDriverSchema>;
export type ScopeNegotiationFinding = z.infer<
  typeof scopeNegotiationFindingSchema
>;
export type ScopeNegotiationProposal = z.infer<
  typeof scopeNegotiationProposalSchema
>;
export type ScopeNegotiation = z.infer<typeof scopeNegotiationSchema>;
export type ScopeNegotiationRequest = z.infer<
  typeof scopeNegotiationRequestSchema
>;
export type ScopeApprovalRequest = z.infer<typeof scopeApprovalRequestSchema>;
export type ScopeApprovalResponse = z.infer<typeof scopeApprovalResponseSchema>;
