import { describe, expect, it } from 'vitest';

import { analyzeResponseSchema } from '../../contracts/http/analyze.js';
import { TO_BE_CONFIRMED } from '../../contracts/http/common.js';
import type { Requirement } from '../../contracts/http/requirements.js';
import type { EvidenceValidationResult } from './evidence-validation.service.js';
import { buildStructuredBrief } from './brief-builder.service.js';

const evidence = (excerpt: string) => ({
  source: 'original_request' as const,
  excerpt,
  startIndex: 0,
  endIndex: excerpt.length,
});

const confirmedRequirement = (
  id: string,
  category: Requirement['category'],
  value: string,
): Requirement => ({
  id,
  category,
  label: `${category} requirement`,
  status: 'confirmed',
  value,
  evidence: [evidence(value)],
});

const unresolvedRequirement = (
  id: string,
  category: Requirement['category'],
  status: 'unclear' | 'missing',
): Requirement =>
  status === 'missing'
    ? {
        id,
        category,
        label: `${category} requirement`,
        status,
        value: TO_BE_CONFIRMED,
      }
    : {
        id,
        category,
        label: `${category} requirement`,
        status,
        value: `Unclear ${category} requirement`,
        evidence: [evidence(`Unclear ${category} requirement`)],
      };

const validationResult = (
  requirements: Requirement[],
  exclusionRequirementIds: string[] = [],
  originalRequest = 'Synthetic client request',
): EvidenceValidationResult => ({
  originalRequest,
  requirements,
  exclusionRequirementIds,
});

describe('buildStructuredBrief', () => {
  it('populates confirmed brief fields and keeps unresolved fields pending', () => {
    const result = buildStructuredBrief(
      validationResult([
        confirmedRequirement(
          'requirement-1',
          'project_overview',
          'A customer booking portal.',
        ),
        confirmedRequirement(
          'requirement-2',
          'functionality',
          'Customers can book appointments.',
        ),
        unresolvedRequirement('requirement-3', 'design', 'unclear'),
        unresolvedRequirement('requirement-4', 'budget', 'missing'),
      ]),
    );

    expect(result.brief.projectName).toEqual({
      status: 'missing',
      value: TO_BE_CONFIRMED,
    });
    expect(result.brief.summary).toEqual({
      status: 'confirmed',
      value: 'A customer booking portal.',
    });
    expect(result.brief.functionality).toEqual({
      status: 'confirmed',
      value: 'Customers can book appointments.',
    });
    expect(result.brief.design).toEqual({
      status: 'unclear',
      value:
        'Needs an answer:\n- Unclear design requirement\n\nStill open: To be confirmed',
    });
    expect(result.brief.budget).toEqual({
      status: 'missing',
      value: TO_BE_CONFIRMED,
    });
    expect(analyzeResponseSchema.safeParse(result).success).toBe(true);
  });

  it('creates deliverables only for confirmed actionable positive requirements', () => {
    const requirements = [
      confirmedRequirement('requirement-1', 'scope', 'Build five pages.'),
      confirmedRequirement(
        'requirement-2',
        'functionality',
        'Include a contact form.',
      ),
      unresolvedRequirement('requirement-3', 'design', 'unclear'),
      unresolvedRequirement('requirement-4', 'technical', 'missing'),
      confirmedRequirement('requirement-5', 'scope', 'Exclude user accounts.'),
      confirmedRequirement('requirement-6', 'budget', 'Budget is ₹50,000.'),
      confirmedRequirement('requirement-7', 'timeline', 'Launch by June.'),
      confirmedRequirement(
        'requirement-8',
        'responsibilities',
        'The client provides copy.',
      ),
      confirmedRequirement(
        'requirement-9',
        'success_criteria',
        'The contact form submits successfully.',
      ),
      confirmedRequirement(
        'requirement-10',
        'content',
        'Use client-provided copy.',
      ),
    ];

    const result = buildStructuredBrief(
      validationResult(requirements, ['requirement-5']),
    );

    expect(
      result.deliverables.map(({ requirementIds }) => requirementIds),
    ).toEqual([['requirement-1'], ['requirement-2']]);
    expect(result.brief.exclusions).toEqual({
      status: 'confirmed',
      value: 'Exclude user accounts.',
    });
  });

  it('adds neutral missing decisions and generates high-priority linked questions', () => {
    const result = buildStructuredBrief(
      validationResult([
        confirmedRequirement(
          'requirement-1',
          'project_overview',
          'A portfolio website.',
        ),
      ]),
    );

    const addedRequirements = result.requirements.slice(1);
    expect(addedRequirements.map(({ category }) => category)).toEqual([
      'scope',
      'functionality',
      'responsibilities',
      'success_criteria',
    ]);
    expect(
      addedRequirements.every(
        (requirement) =>
          requirement.status === 'missing' &&
          requirement.value === TO_BE_CONFIRMED,
      ),
    ).toBe(true);
    expect(
      result.clarificationQuestions.map(
        ({ question, priority, requirementIds }) => ({
          question,
          priority,
          requirementIds,
        }),
      ),
    ).toEqual([
      {
        question: 'What other work should be included?',
        priority: 'high',
        requirementIds: ['requirement-2'],
      },
      {
        question: 'What must the finished project do?',
        priority: 'high',
        requirementIds: ['requirement-3'],
      },
      {
        question: 'Who will handle each part of the project?',
        priority: 'high',
        requirementIds: ['requirement-4'],
      },
      {
        question: 'How will you decide the finished work is ready?',
        priority: 'high',
        requirementIds: ['requirement-5'],
      },
    ]);
  });

  it('deduplicates questions and links every unresolved requirement in a category', () => {
    const result = buildStructuredBrief(
      validationResult([
        unresolvedRequirement('requirement-1', 'functionality', 'unclear'),
        unresolvedRequirement('requirement-2', 'functionality', 'missing'),
        confirmedRequirement(
          'requirement-3',
          'responsibilities',
          'The client provides approved content.',
        ),
        confirmedRequirement(
          'requirement-4',
          'success_criteria',
          'The form submits successfully.',
        ),
        confirmedRequirement('requirement-5', 'scope', 'Build a website.'),
      ]),
    );

    const functionalityQuestions = result.clarificationQuestions.filter(
      ({ question }) => question === 'What must the finished project do?',
    );

    expect(functionalityQuestions).toHaveLength(1);
    expect(functionalityQuestions[0]?.requirementIds).toEqual([
      'requirement-1',
      'requirement-2',
    ]);
  });

  it('does not treat an exclusion as the positive scope decision', () => {
    const result = buildStructuredBrief(
      validationResult(
        [
          confirmedRequirement(
            'requirement-1',
            'scope',
            'A mobile app is excluded.',
          ),
          confirmedRequirement(
            'requirement-2',
            'functionality',
            'Provide appointment booking.',
          ),
          confirmedRequirement(
            'requirement-3',
            'responsibilities',
            'The client provides content.',
          ),
          confirmedRequirement(
            'requirement-4',
            'success_criteria',
            'Booking submissions succeed.',
          ),
        ],
        ['requirement-1'],
      ),
    );

    expect(result.brief.scope).toEqual({
      status: 'missing',
      value: TO_BE_CONFIRMED,
    });
    expect(result.requirements).toContainEqual(
      expect.objectContaining({ category: 'scope', status: 'missing' }),
    );
  });

  it('preserves the latest real-response facts despite imperfect overview categorization', () => {
    const originalRequest =
      'Build a fictional five-page portfolio website with Home, About, Services, Work, and Contact pages. Include a contact form. Do not include user accounts or ecommerce. The client will provide approved copy.';
    const requirements = [
      confirmedRequirement(
        'requirement-1',
        'project_overview',
        'Build a five-page portfolio website with Home, About, Services, Work, and Contact pages.',
      ),
      confirmedRequirement(
        'requirement-2',
        'functionality',
        'Include a contact form.',
      ),
      confirmedRequirement(
        'requirement-3',
        'scope',
        'User accounts are excluded.',
      ),
      confirmedRequirement('requirement-4', 'scope', 'Ecommerce is excluded.'),
      confirmedRequirement(
        'requirement-5',
        'responsibilities',
        'The client will provide approved copy.',
      ),
      unresolvedRequirement('requirement-6', 'responsibilities', 'missing'),
      unresolvedRequirement('requirement-7', 'success_criteria', 'missing'),
    ];

    const result = buildStructuredBrief(
      validationResult(
        requirements,
        ['requirement-3', 'requirement-4'],
        originalRequest,
      ),
    );

    expect(result.originalRequest).toBe(originalRequest);
    expect(result.brief.scope).toEqual({
      status: 'unclear',
      value:
        'Confirmed:\n- Build a five-page portfolio website with Home, About, Services, Work, and Contact pages.\n\nStill open: To be confirmed',
    });
    expect(result.brief.functionality).toEqual({
      status: 'confirmed',
      value: 'Include a contact form.',
    });
    expect(result.brief.exclusions).toEqual({
      status: 'confirmed',
      value: '- User accounts are excluded.\n- Ecommerce is excluded.',
    });
    expect(result.brief.responsibilities).toEqual({
      status: 'unclear',
      value:
        'Confirmed:\n- The client will provide approved copy.\n\nStill open: To be confirmed',
    });
    expect(
      result.deliverables.map(({ requirementIds }) => requirementIds),
    ).toEqual([['requirement-1'], ['requirement-2']]);
    expect(
      result.deliverables.flatMap(({ requirementIds }) => requirementIds),
    ).not.toEqual(expect.arrayContaining(['requirement-3', 'requirement-4']));
    expect(result.clarificationQuestions).toContainEqual(
      expect.objectContaining({
        question: 'Who will handle the work that is still unassigned?',
        requirementIds: ['requirement-6'],
      }),
    );
    expect(result.clarificationQuestions).toContainEqual(
      expect.objectContaining({
        question: 'What other work should be included?',
      }),
    );
    expect(
      result.clarificationQuestions.some(({ question }) =>
        question.includes('Which pages or work should be included?'),
      ),
    ).toBe(false);
    expect(analyzeResponseSchema.safeParse(result).success).toBe(true);
  });

  it('keeps a confirmed overview deliverable while leaving a subjective design request unresolved', () => {
    const originalRequest =
      'I need a modern portfolio website to showcase my video editing work.';
    const result = buildStructuredBrief(
      validationResult(
        [
          confirmedRequirement(
            'requirement-1',
            'project_overview',
            'A portfolio website is required to showcase the client’s video editing work.',
          ),
          unresolvedRequirement('requirement-2', 'design', 'unclear'),
        ],
        [],
        originalRequest,
      ),
    );

    expect(result.originalRequest).toBe(originalRequest);
    expect(result.deliverables).toContainEqual(
      expect.objectContaining({ requirementIds: ['requirement-1'] }),
    );
    expect(result.brief.design.status).toBe('unclear');
    expect(result.requirements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          category: 'functionality',
          status: 'missing',
        }),
        expect.objectContaining({
          category: 'responsibilities',
          status: 'missing',
        }),
        expect.objectContaining({
          category: 'success_criteria',
          status: 'missing',
        }),
      ]),
    );
  });

  it('uses specific AI questions and choices in the selected language', () => {
    const result = buildStructuredBrief(
      {
        ...validationResult([
          confirmedRequirement(
            'requirement-1',
            'project_overview',
            'Video portfolio website banana hai.',
          ),
          unresolvedRequirement('requirement-2', 'functionality', 'missing'),
        ]),
        clarificationSuggestions: new Map([
          [
            'requirement-2',
            {
              question: 'Aapki website par log videos kaise dekhenge?',
              whyItMatters:
                'Is choice se hosting ka kaam aur cost badal sakti hai.',
              suggestedAnswers: [
                {
                  label: 'YouTube ya Vimeo links',
                  tradeoff: 'Hosting ka kaam usually kam hota hai.',
                },
                {
                  label: 'Videos direct upload',
                  tradeoff: 'Control zyada, par cost badh sakti hai.',
                },
              ],
              priority: 'high',
            },
          ],
        ]),
      },
      'hinglish',
    );

    expect(result.language).toBe('hinglish');
    expect(result.clarificationQuestions).toContainEqual(
      expect.objectContaining({
        question: 'Aapki website par log videos kaise dekhenge?',
        whyItMatters: 'Is choice se hosting ka kaam aur cost badal sakti hai.',
        suggestedAnswers: [
          expect.objectContaining({ label: 'YouTube ya Vimeo links' }),
          expect.objectContaining({ label: 'Videos direct upload' }),
        ],
        requirementIds: ['requirement-2'],
      }),
    );
  });

  it('creates stable, independently trackable deliverables for atomic requirements', () => {
    const requirements = [
      ['requirement-1', 'scope', 'A homepage is required.'],
      ['requirement-2', 'scope', 'A product catalog is required.'],
      ['requirement-4', 'functionality', 'A shopping cart is required.'],
      ['requirement-5', 'functionality', 'Razorpay integration is required.'],
      ['requirement-7', 'functionality', 'Customer login is required.'],
      ['requirement-8', 'functionality', 'An admin panel is required.'],
    ].map(([id, category, value]) =>
      confirmedRequirement(
        id ?? '',
        category as Requirement['category'],
        value ?? '',
      ),
    );

    const result = buildStructuredBrief(validationResult(requirements));

    expect(result.deliverables).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'deliverable-1',
          name: 'Homepage',
          requirementIds: ['requirement-1'],
        }),
        expect.objectContaining({
          id: 'deliverable-5',
          name: 'Razorpay integration',
          requirementIds: ['requirement-5'],
        }),
        expect.objectContaining({
          id: 'deliverable-8',
          name: 'Admin panel',
          requirementIds: ['requirement-8'],
        }),
      ]),
    );
    expect(result.deliverables).toHaveLength(6);
  });

  it('uses project-neutral fallback questions for non-website work', () => {
    const result = buildStructuredBrief(
      validationResult([
        confirmedRequirement(
          'requirement-1',
          'project_overview',
          'Edit a promotional video.',
        ),
      ]),
    );

    expect(
      result.clarificationQuestions.map(({ question }) => question).join(' '),
    ).not.toMatch(/website|pages|hosting/iu);
  });
});
