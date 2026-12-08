import { describe, expect, it } from 'vitest';

import { TO_BE_CONFIRMED } from '../../contracts/http/common.js';
import { requirementSchema } from '../../contracts/http/requirements.js';
import type { RawExtractedRequirement } from './requirement-extraction-response.schema.js';
import { validateRequirementEvidence } from './evidence-validation.service.js';

type RawConfirmedPositiveRequirement = Extract<
  RawExtractedRequirement,
  { status: 'confirmed'; kind: 'requirement' }
>;

const confirmedRequirement = (
  overrides: Partial<RawConfirmedPositiveRequirement> = {},
): RawConfirmedPositiveRequirement => ({
  category: 'functionality',
  kind: 'requirement',
  basis: 'explicit_requirement',
  statement: 'Customers can book appointments online.',
  status: 'confirmed',
  sourceQuotations: ['Customers can book appointments online.'],
  suggestedClarificationQuestion: null,
  ...overrides,
});

describe('validateRequirementEvidence', () => {
  it('accepts exact quotations and creates public-contract evidence spans', () => {
    const originalRequest =
      'Please note: Customers can book appointments online. Thanks.';

    const result = validateRequirementEvidence(originalRequest, [
      confirmedRequirement(),
    ]);

    expect(result.requirements).toEqual([
      {
        id: 'requirement-1',
        category: 'functionality',
        label: 'Required functionality',
        status: 'confirmed',
        value: 'Customers can book appointments online.',
        evidence: [
          {
            source: 'original_request',
            excerpt: 'Customers can book appointments online.',
            startIndex: 13,
            endIndex: 52,
          },
        ],
      },
    ]);
    expect(
      result.requirements.every(
        (requirement) => requirementSchema.safeParse(requirement).success,
      ),
    ).toBe(true);
  });

  it('downgrades a fabricated quotation to missing without replacement evidence', () => {
    const fabricatedExclusion: RawExtractedRequirement = {
      category: 'functionality',
      kind: 'exclusion',
      basis: 'explicit_exclusion',
      statement: 'Customers can book appointments online.',
      status: 'confirmed',
      sourceQuotations: ['Customers can book appointments online.'],
      suggestedClarificationQuestion: null,
    };
    const result = validateRequirementEvidence('Build a brochure website.', [
      fabricatedExclusion,
    ]);

    expect(result.requirements).toEqual([
      {
        id: 'requirement-1',
        category: 'functionality',
        label: 'Required functionality',
        status: 'missing',
        value: TO_BE_CONFIRMED,
      },
    ]);
    expect(result.exclusionRequirementIds).toEqual([]);
  });

  it.each(['', '   ', '\n\t'])('rejects an empty quotation %j', (quotation) => {
    const result = validateRequirementEvidence('Some client request', [
      confirmedRequirement({ sourceQuotations: [quotation] }),
    ]);

    expect(result.requirements[0]).toMatchObject({
      status: 'missing',
      value: TO_BE_CONFIRMED,
    });
    expect(result.requirements[0]).not.toHaveProperty('evidence');
  });

  it('rejects invalid evidence among multiple quotations and removes confirmed status', () => {
    const validQuotation = 'The website must support booking.';
    const result = validateRequirementEvidence(validQuotation, [
      confirmedRequirement({
        statement: 'The website must support booking and cancellation.',
        sourceQuotations: [
          validQuotation,
          'The website must support cancellation.',
        ],
      }),
    ]);

    expect(result.requirements).toEqual([
      {
        id: 'requirement-1',
        category: 'functionality',
        label: 'Required functionality',
        status: 'unclear',
        value: 'The website must support booking and cancellation.',
        evidence: [
          {
            source: 'original_request',
            excerpt: validQuotation,
            startIndex: 0,
            endIndex: validQuotation.length,
          },
        ],
      },
    ]);
  });

  it('never promotes an unresolved requirement when its quotation is valid', () => {
    const quotation = 'The launch should be soon.';
    const unresolvedRequirement: RawExtractedRequirement = {
      category: 'timeline',
      kind: 'requirement',
      basis: 'unresolved_decision',
      statement: 'The required launch date is unclear.',
      status: 'unclear',
      sourceQuotations: [quotation],
      suggestedClarificationQuestion: {
        question: 'What is the required launch date?',
        whyItMatters: 'The date affects delivery planning.',
        suggestedAnswers: [],
        priority: 'high',
      },
    };

    const result = validateRequirementEvidence(quotation, [
      unresolvedRequirement,
    ]);

    expect(result.requirements[0]).toMatchObject({
      status: 'unclear',
      value: 'The required launch date is unclear.',
    });
  });

  it('neutralizes unsupported factual and responsibility claims on missing items', () => {
    const missingResponsibility: RawExtractedRequirement = {
      category: 'responsibilities',
      kind: 'requirement',
      basis: 'missing_decision',
      statement: 'The client will provide all approved content.',
      status: 'missing',
      sourceQuotations: [],
      suggestedClarificationQuestion: {
        question: 'Who will provide the approved content?',
        whyItMatters: 'This answer assigns the work.',
        suggestedAnswers: [],
        priority: 'high',
      },
    };

    const result = validateRequirementEvidence('Build a portfolio website.', [
      missingResponsibility,
    ]);

    expect(result.requirements).toEqual([
      {
        id: 'requirement-1',
        category: 'responsibilities',
        label: 'Project responsibilities',
        status: 'missing',
        value: TO_BE_CONFIRMED,
      },
    ]);
    expect(JSON.stringify(result.requirements)).not.toContain(
      'The client will provide',
    );
  });

  it('preserves supported explicit exclusions separately', () => {
    const quotation = 'Do not include user accounts.';
    const exclusion: RawExtractedRequirement = {
      category: 'scope',
      kind: 'exclusion',
      basis: 'explicit_exclusion',
      statement: 'User accounts are excluded from scope.',
      status: 'confirmed',
      sourceQuotations: [quotation],
      suggestedClarificationQuestion: null,
    };
    const result = validateRequirementEvidence(quotation, [exclusion]);

    expect(result.requirements[0]).toMatchObject({
      id: 'requirement-1',
      category: 'scope',
      status: 'confirmed',
      value: 'User accounts are excluded from scope.',
    });
    expect(result.exclusionRequirementIds).toEqual(['requirement-1']);
  });

  it('removes exact duplicates while preserving distinct decisions', () => {
    const booking = confirmedRequirement();
    const cancellation = confirmedRequirement({
      statement: 'Customers can cancel appointments online.',
      sourceQuotations: ['Customers can cancel appointments online.'],
    });
    const originalRequest = `${booking.sourceQuotations[0]} ${cancellation.sourceQuotations[0]}`;

    const result = validateRequirementEvidence(originalRequest, [
      booking,
      { ...booking },
      cancellation,
    ]);

    expect(result.requirements).toHaveLength(2);
    expect(result.requirements.map(({ id, value }) => ({ id, value }))).toEqual(
      [
        {
          id: 'requirement-1',
          value: 'Customers can book appointments online.',
        },
        {
          id: 'requirement-2',
          value: 'Customers can cancel appointments online.',
        },
      ],
    );
  });

  it('conservatively merges duplicate evidence without depending on input order', () => {
    const originalRequest = 'Customers can book appointments online.';
    const validRequirement = confirmedRequirement();
    const unsupportedDuplicate = confirmedRequirement({
      sourceQuotations: ['A fabricated quotation.'],
    });

    const validFirst = validateRequirementEvidence(originalRequest, [
      validRequirement,
      unsupportedDuplicate,
    ]);
    const unsupportedFirst = validateRequirementEvidence(originalRequest, [
      unsupportedDuplicate,
      validRequirement,
    ]);

    expect(validFirst.requirements).toEqual(unsupportedFirst.requirements);
    expect(validFirst.requirements).toEqual([
      {
        id: 'requirement-1',
        category: 'functionality',
        label: 'Required functionality',
        status: 'unclear',
        value: 'Customers can book appointments online.',
        evidence: [
          {
            source: 'original_request',
            excerpt: 'Customers can book appointments online.',
            startIndex: 0,
            endIndex: originalRequest.length,
          },
        ],
      },
    ]);
  });

  it('preserves the original request without trimming or rewriting it', () => {
    const originalRequest =
      '  Customers can book appointments online.\nKeep spacing.  ';

    const result = validateRequirementEvidence(originalRequest, [
      confirmedRequirement(),
    ]);

    expect(result.originalRequest).toBe(originalRequest);
    expect(result.requirements[0]).toMatchObject({
      evidence: [
        {
          startIndex: 2,
          excerpt: 'Customers can book appointments online.',
        },
      ],
    });
  });

  it('accepts exact evidence from an explicit client answer', () => {
    const quotation = 'Visitors can submit a contact form.';
    const result = validateRequirementEvidence(
      'Build a portfolio website.',
      [
        confirmedRequirement({
          sourceQuotations: [quotation],
          statement: quotation,
        }),
      ],
      [{ id: 'client-answer-1', answer: `  ${quotation}  ` }],
    );

    expect(result.requirements[0]).toMatchObject({
      status: 'confirmed',
      evidence: [
        {
          source: 'client_answer',
          clientAnswerId: 'client-answer-1',
          excerpt: quotation,
        },
      ],
    });
  });

  it('rejects fabricated evidence attributed to a client answer', () => {
    const result = validateRequirementEvidence(
      'Build a portfolio website.',
      [confirmedRequirement({ sourceQuotations: ['Invented answer.'] })],
      [{ id: 'client-answer-1', answer: 'Use a contact form.' }],
    );

    expect(result.requirements[0]).toMatchObject({
      status: 'missing',
      value: TO_BE_CONFIRMED,
    });
  });

  it('does not apply one clause negation to an unrelated positive requirement', () => {
    const originalRequest = 'Build a portfolio website without customer login.';
    const result = validateRequirementEvidence(originalRequest, [
      confirmedRequirement({
        category: 'project_overview',
        statement: 'Build a portfolio website.',
        sourceQuotations: ['Build a portfolio website'],
      }),
      confirmedRequirement({
        statement: 'Customer login is required.',
        sourceQuotations: ['customer login'],
      }),
    ]);

    expect(result.requirements[0]).toMatchObject({ status: 'confirmed' });
    expect(result.requirements[1]).toMatchObject({ status: 'missing' });
  });

  it('accepts normalized currency formatting without changing the quotation', () => {
    const originalRequest = 'My budget is ₹15,000.';
    const result = validateRequirementEvidence(originalRequest, [
      confirmedRequirement({
        category: 'budget',
        statement: 'Budget is INR 15000.',
        sourceQuotations: [originalRequest],
      }),
    ]);

    expect(result.requirements[0]).toMatchObject({
      status: 'confirmed',
      evidence: [expect.objectContaining({ excerpt: originalRequest })],
    });
  });
});
