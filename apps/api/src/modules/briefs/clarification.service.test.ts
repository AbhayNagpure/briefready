import { beforeEach, describe, expect, it, vi } from 'vitest';

const extractRequirementsMock = vi.hoisted(() => vi.fn());

vi.mock('./requirement-extraction.service.js', () => ({
  extractRequirements: extractRequirementsMock,
}));

import type { ClarifyRequest } from '../../contracts/http/clarify.js';
import type { Requirement } from '../../contracts/http/requirements.js';
import { GroqIntegrationError } from '../../integrations/groq.js';
import { buildStructuredBrief } from './brief-builder.service.js';
import { clarifyBrief } from './clarification.service.js';

const originalRequest = 'Build a portfolio website. Launch in June.';
const originalEvidence = (excerpt: string) => ({
  source: 'original_request' as const,
  excerpt,
  startIndex: originalRequest.indexOf(excerpt),
  endIndex: originalRequest.indexOf(excerpt) + excerpt.length,
});

const previousAnalysis = buildStructuredBrief({
  originalRequest,
  exclusionRequirementIds: [],
  requirements: [
    {
      id: 'requirement-1',
      category: 'project_overview',
      label: 'Project overview',
      status: 'confirmed',
      value: 'Build a portfolio website.',
      evidence: [originalEvidence('Build a portfolio website.')],
    },
    {
      id: 'requirement-2',
      category: 'timeline',
      label: 'Project timeline',
      status: 'confirmed',
      value: 'Launch in June.',
      evidence: [originalEvidence('Launch in June.')],
    },
    {
      id: 'requirement-3',
      category: 'functionality',
      label: 'Required functionality',
      status: 'missing',
      value: 'To be confirmed',
    },
    {
      id: 'requirement-4',
      category: 'responsibilities',
      label: 'Project responsibilities',
      status: 'missing',
      value: 'To be confirmed',
    },
    {
      id: 'requirement-5',
      category: 'success_criteria',
      label: 'Success criteria',
      status: 'missing',
      value: 'To be confirmed',
    },
    {
      id: 'requirement-6',
      category: 'scope',
      label: 'Project scope',
      status: 'missing',
      value: 'To be confirmed',
    },
  ] satisfies Requirement[],
});

const functionalityQuestion = previousAnalysis.clarificationQuestions.find(
  ({ requirementIds }) => requirementIds.includes('requirement-3'),
);

if (functionalityQuestion === undefined) {
  throw new Error('Expected a functionality question fixture');
}

const request = (
  answer: ClarifyRequest['answers'][number],
): ClarifyRequest => ({
  language: 'english',
  originalRequest,
  previousAnalysis,
  previousAnswers: [],
  answers: [answer],
});

beforeEach(() => {
  extractRequirementsMock.mockReset();
});

describe('clarifyBrief', () => {
  it('turns an explicit answer into verified evidence while preserving prior facts', async () => {
    const answer = 'Visitors can submit a contact form.';
    extractRequirementsMock.mockResolvedValue([
      {
        category: 'functionality',
        kind: 'requirement',
        statement: answer,
        status: 'confirmed',
        sourceQuotations: [answer],
        suggestedClarificationQuestion: null,
      },
    ]);

    const result = await clarifyBrief(
      request({
        questionId: functionalityQuestion.id,
        question: functionalityQuestion.question,
        status: 'answered',
        answer,
      }),
    );

    expect(result.analysis.originalRequest).toBe(originalRequest);
    expect(result.analysis.requirements).toContainEqual(
      expect.objectContaining({
        id: 'requirement-3',
        status: 'confirmed',
        value: answer,
        evidence: [
          {
            source: 'client_answer',
            clientAnswerId: 'client-answer-1',
            excerpt: answer,
          },
        ],
      }),
    );
    expect(result.analysis.requirements).toContainEqual(
      expect.objectContaining({
        id: 'requirement-1',
        value: 'Build a portfolio website.',
      }),
    );
  });

  it('keeps skipped questions unresolved without calling the provider', async () => {
    const result = await clarifyBrief(
      request({
        questionId: functionalityQuestion.id,
        question: functionalityQuestion.question,
        status: 'skipped',
      }),
    );

    expect(result.analysis).toEqual(previousAnalysis);
    expect(result.answerHistory).toEqual([]);
    expect(extractRequirementsMock).not.toHaveBeenCalled();
  });

  it('keeps conflicting original and answer evidence unresolved', async () => {
    const answer = 'The launch must be in July.';
    extractRequirementsMock.mockResolvedValue([
      {
        category: 'timeline',
        kind: 'requirement',
        statement: 'The launch month is conflicting.',
        status: 'unclear',
        sourceQuotations: ['Launch in June.', answer],
        suggestedClarificationQuestion: {
          question: 'Which launch month governs?',
          whyItMatters: 'The date affects delivery planning.',
          suggestedAnswers: [],
          priority: 'high',
        },
      },
    ]);

    const result = await clarifyBrief(
      request({
        questionId: functionalityQuestion.id,
        question: functionalityQuestion.question,
        status: 'answered',
        answer,
      }),
    );

    expect(result.analysis.requirements).toContainEqual(
      expect.objectContaining({
        id: 'requirement-2',
        category: 'timeline',
        status: 'unclear',
      }),
    );
  });

  it('does not accept fabricated answer evidence or erase confirmed information', async () => {
    extractRequirementsMock.mockResolvedValue([
      {
        category: 'functionality',
        kind: 'requirement',
        statement: 'Visitors can make payments.',
        status: 'confirmed',
        sourceQuotations: ['Visitors can make payments.'],
        suggestedClarificationQuestion: null,
      },
    ]);

    const result = await clarifyBrief(
      request({
        questionId: functionalityQuestion.id,
        question: functionalityQuestion.question,
        status: 'answered',
        answer: 'Visitors can submit a contact form.',
      }),
    );

    expect(result.analysis.requirements).toContainEqual(
      expect.objectContaining({ id: 'requirement-3', status: 'missing' }),
    );
    expect(result.analysis.requirements).toContainEqual(
      expect.objectContaining({ id: 'requirement-1', status: 'confirmed' }),
    );
  });

  it('replaces a confirmed fact only when an answer explicitly corrects an untargeted decision', async () => {
    const answer = 'Correction: the launch must be in July.';
    extractRequirementsMock.mockResolvedValue([
      {
        category: 'timeline',
        kind: 'requirement',
        statement: 'The launch must be in July.',
        status: 'confirmed',
        sourceQuotations: [answer],
        suggestedClarificationQuestion: null,
      },
    ]);

    const result = await clarifyBrief(
      request({
        questionId: functionalityQuestion.id,
        question: functionalityQuestion.question,
        status: 'answered',
        answer,
      }),
    );

    expect(result.analysis.requirements).toContainEqual(
      expect.objectContaining({
        id: 'requirement-2',
        status: 'confirmed',
        value: 'The launch must be in July.',
        evidence: [expect.objectContaining({ source: 'client_answer' })],
      }),
    );
    expect(result.analysis.requirements).not.toContainEqual(
      expect.objectContaining({ value: 'Launch in June.' }),
    );
  });

  it('propagates provider failures without returning a successful draft', async () => {
    const providerError = new GroqIntegrationError(
      'RATE_LIMIT_ERROR',
      'Sanitized provider failure',
    );
    extractRequirementsMock.mockRejectedValue(providerError);

    await expect(
      clarifyBrief(
        request({
          questionId: functionalityQuestion.id,
          question: functionalityQuestion.question,
          status: 'answered',
          answer: 'Visitors can submit a contact form.',
        }),
      ),
    ).rejects.toBe(providerError);
  });
});
