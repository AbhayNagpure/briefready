import { describe, expect, it } from 'vitest';

import type {
  AnalyzeResponse,
  ProjectBrief,
  ReadinessAssessment,
  ScopeNegotiation,
} from '../../lib/briefs-api';
import { TO_BE_CONFIRMED } from '../../lib/briefs-api';
import {
  createEditableBriefValues,
  editableBriefFieldStatus,
  formatBriefForCopy,
  formatAcceptanceChecklistForCopy,
  formatDeliverablesForCopy,
  formatQuestionsForCopy,
  formatScopeProposalForCopy,
  type EditableBriefValues,
  type EditableDeliverable,
  type EditableQuestion,
} from './output-formatters';

const missingField = {
  status: 'missing',
  value: TO_BE_CONFIRMED,
} as const;

const createBrief = (overrides: Partial<ProjectBrief> = {}): ProjectBrief => ({
  projectName: missingField,
  summary: missingField,
  objectives: missingField,
  targetAudience: missingField,
  scope: missingField,
  exclusions: missingField,
  functionality: missingField,
  design: missingField,
  content: missingField,
  responsibilities: missingField,
  constraints: missingField,
  timeline: missingField,
  budget: missingField,
  successCriteria: missingField,
  ...overrides,
});

describe('formatAcceptanceChecklistForCopy', () => {
  const analysis: AnalyzeResponse = {
    language: 'english',
    originalRequest: 'Build a store with payments. The audience is open.',
    brief: createBrief({
      scope: { status: 'confirmed', value: 'Build a store with payments.' },
    }),
    requirements: [
      {
        id: 'requirement-store',
        category: 'scope',
        label: 'Online store',
        status: 'confirmed',
        value: 'Build an online store.',
        evidence: [
          {
            source: 'original_request',
            excerpt: 'Build a store',
            startIndex: 0,
            endIndex: 13,
          },
        ],
      },
      {
        id: 'requirement-payment',
        category: 'functionality',
        label: 'Payments',
        status: 'confirmed',
        value: 'Accept online payments.',
        evidence: [
          {
            source: 'original_request',
            excerpt: 'payments',
            startIndex: 19,
            endIndex: 27,
          },
        ],
      },
      {
        id: 'requirement-audience',
        category: 'target_audience',
        label: 'Target audience',
        status: 'unclear',
        value: 'The audience is open.',
        evidence: [
          {
            source: 'original_request',
            excerpt: 'The audience is open.',
            startIndex: 29,
            endIndex: 50,
          },
        ],
      },
    ],
    deliverables: [
      {
        id: 'deliverable-store',
        name: 'Online store',
        description: 'Build the online store.',
        requirementIds: ['requirement-store'],
      },
      {
        id: 'deliverable-payment',
        name: 'Payment setup',
        description: 'Accept online payments.',
        requirementIds: ['requirement-payment'],
      },
    ],
    clarificationQuestions: [
      {
        id: 'question-audience',
        question: 'Who will use the store?',
        whyItMatters: 'The audience affects project decisions.',
        suggestedAnswers: [],
        priority: 'high',
        requirementIds: ['requirement-audience'],
      },
    ],
    scopeOverlay: {
      proposalId: 'proposal-1',
      proposalTitle: 'Store first',
      analysisFingerprint: '0'.repeat(64),
      priorities: [
        { requirementId: 'requirement-store', priority: 'essential' },
        { requirementId: 'requirement-payment', priority: 'deferred' },
      ],
    },
  };
  const assessment: ReadinessAssessment = {
    analysisFingerprint: '1'.repeat(64),
    status: 'blocked',
    unresolvedDecisions: [
      { requirementId: 'requirement-audience', classification: 'blocking' },
    ],
    acceptanceCriteria: [],
    acceptanceCriteriaApproved: false,
  };
  const criteria = [
    {
      id: 'acceptance-store',
      deliverableId: 'deliverable-store',
      statement: 'The online store opens successfully.',
    },
    {
      id: 'acceptance-payment',
      deliverableId: 'deliverable-payment',
      statement: 'Online payments can be completed.',
    },
  ];

  it('creates a plain-text checklist without deferred work or internal IDs', () => {
    const output = formatAcceptanceChecklistForCopy(
      analysis,
      assessment,
      criteria,
      'english',
      [
        {
          ...analysis.deliverables[0]!,
          name: 'Edited online store',
        },
        analysis.deliverables[1]!,
      ],
    );

    expect(output).toContain('Project Completion Checklist');
    expect(output).toContain('Status: Decisions needed before starting');
    expect(output).toContain(
      '1. Edited online store\n   [ ] The online store opens successfully.',
    );
    expect(output).toContain(
      'Decisions Needed Before Starting\n- Target audience',
    );
    expect(output).not.toContain('Online payments can be completed.');
    expect(output).not.toContain('requirement-');
    expect(output).not.toContain('deliverable-');
  });

  it('uses Hinglish checklist labels without rewriting criterion text', () => {
    const output = formatAcceptanceChecklistForCopy(
      analysis,
      assessment,
      criteria.slice(0, 1),
      'hinglish',
    );

    expect(output).toContain('Shuru karne se pehle decisions chahiye');
    expect(output).toContain('The online store opens successfully.');
    expect(output).toContain('Shuru Karne Se Pehle Tay Karein');
  });
});

const valuesFor = (
  brief: ProjectBrief,
  overrides: Partial<EditableBriefValues> = {},
): EditableBriefValues => ({
  ...createEditableBriefValues(brief),
  ...overrides,
});

const question = (
  overrides: Partial<EditableQuestion> = {},
): EditableQuestion => ({
  id: 'question-1',
  question: 'When should the project launch?',
  whyItMatters: 'This affects delivery planning.',
  suggestedAnswers: [
    { label: 'Within one month', tradeoff: 'Less time for revisions' },
    { label: 'Within two months', tradeoff: null },
  ],
  priority: 'high',
  requirementIds: ['requirement-1'],
  ...overrides,
});

describe('formatBriefForCopy', () => {
  it('distinguishes canonical, manual and incomplete brief values', () => {
    expect(
      editableBriefFieldStatus('confirmed', 'Confirmed value', false),
    ).toBe('confirmed');
    expect(editableBriefFieldStatus('missing', 'Added by the user', true)).toBe(
      'edited',
    );
    expect(editableBriefFieldStatus('confirmed', '', true)).toBe('incomplete');
    expect(editableBriefFieldStatus('missing', TO_BE_CONFIRMED, false)).toBe(
      'missing',
    );
  });

  it('creates a detailed, shareable brief without internal metadata', () => {
    const brief = createBrief({
      projectName: { status: 'confirmed', value: 'Rao Bakery Website' },
      summary: {
        status: 'confirmed',
        value:
          'Create a website for Rao Bakery.\nCustomers should be able to view products and contact the bakery.',
      },
      objectives: {
        status: 'confirmed',
        value: 'Help local customers discover and order bakery products.',
      },
      targetAudience: {
        status: 'confirmed',
        value: 'Local families and event customers.',
      },
      scope: {
        status: 'confirmed',
        value: '- Home page\n- Product menu\n- Contact page',
      },
      functionality: {
        status: 'confirmed',
        value: '- Product gallery\n- WhatsApp enquiry button',
      },
      design: {
        status: 'confirmed',
        value: 'Use warm colours and the existing bakery logo.',
      },
      content: {
        status: 'confirmed',
        value: 'The client will provide product names, prices, and photos.',
      },
      responsibilities: {
        status: 'confirmed',
        value:
          'Client: provide final content.\nFreelancer: design and build the website.',
      },
      constraints: {
        status: 'confirmed',
        value: 'The website must work well on mobile phones.',
      },
      budget: { status: 'confirmed', value: '₹30,000' },
      timeline: { status: 'confirmed', value: 'Six weeks' },
      exclusions: {
        status: 'confirmed',
        value: 'Online payment and customer accounts are not included.',
      },
      successCriteria: {
        status: 'confirmed',
        value:
          'All agreed pages work on mobile and the WhatsApp enquiry opens correctly.',
      },
    });

    const output = formatBriefForCopy(brief, valuesFor(brief));

    expect(output).toBe(`Project Brief

1. Project Overview
Project name: Rao Bakery Website

Summary:
Create a website for Rao Bakery.
Customers should be able to view products and contact the bakery.

2. Project Goal
Help local customers discover and order bakery products.

3. Target Audience
Local families and event customers.

4. Pages and Scope
- Home page
- Product menu
- Contact page

5. Required Features
- Product gallery
- WhatsApp enquiry button

6. Design Preferences
Use warm colours and the existing bakery logo.

7. Content Requirements
The client will provide product names, prices, and photos.

8. Responsibilities
Client: provide final content.
Freelancer: design and build the website.

9. Technical Requirements
The website must work well on mobile phones.

10. Budget and Timeline
Budget: ₹30,000

Deadline: Six weeks

11. Out of Scope
Online payment and customer accounts are not included.

12. Completion Criteria
All agreed pages work on mobile and the WhatsApp enquiry opens correctly.`);
    expect(output).not.toContain('[confirmed]');
    expect(output).not.toContain('requirement-');
    expect(output).not.toContain(TO_BE_CONFIRMED);
  });

  it('keeps confirmed details and consolidates unresolved information', () => {
    const brief = createBrief({
      summary: {
        status: 'confirmed',
        value: 'Create a portfolio website for video editing work.',
      },
      objectives: {
        status: 'confirmed',
        value: 'Create a portfolio website for video editing work.',
      },
      design: {
        status: 'unclear',
        value:
          'Confirmed:\n- Use the client’s existing logo.\n\nNeeds an answer:\n- The word “modern” is not specific.\n\nStill open: To be confirmed',
      },
      budget: { status: 'confirmed', value: '₹15,000' },
    });

    const output = formatBriefForCopy(brief, valuesFor(brief));

    expect(output).toBe(`Project Brief

1. Project Overview
Summary: Create a portfolio website for video editing work.

2. Design Preferences
- Use the client’s existing logo.

3. Budget and Timeline
Budget: ₹15,000

4. Pending Decisions
- Project name
- Who will use it
- What is included
- Not included
- Features
- Design:
  - The word “modern” is not specific.
- Content
- Who does what
- Limits
- Deadline
- Done when`);
    expect(output).not.toContain('Project Goal');
    expect(output.match(/To be confirmed/g)).toBeNull();
    expect(output.match(/Create a portfolio website/g)).toHaveLength(1);
  });

  it('uses manual edits even when the original field was unresolved', () => {
    const brief = createBrief({
      summary: {
        status: 'confirmed',
        value: 'Create a small business website.',
      },
      scope: missingField,
      design: {
        status: 'unclear',
        value:
          'Needs an answer:\n- A simple design.\n\nStill open: To be confirmed',
      },
    });
    const values = valuesFor(brief, {
      summary:
        'Create a five-page website.\nKeep the complete client-approved description here.',
      scope: '- Home\n- About\n- Services\n- Gallery\n- Contact',
      design: 'Use a clean layout with large product photos.',
    });

    const output = formatBriefForCopy(brief, values);

    expect(output).toContain(
      'Create a five-page website.\nKeep the complete client-approved description here.',
    );
    expect(output).toContain(
      '- Home\n- About\n- Services\n- Gallery\n- Contact',
    );
    expect(output).toContain('Use a clean layout with large product photos.');
    expect(output).not.toContain('- What is included');
    expect(output).not.toContain('- Design');
  });

  it('moves an emptied confirmed field into pending decisions', () => {
    const brief = createBrief({
      summary: {
        status: 'confirmed',
        value: 'Create a small business website.',
      },
    });
    const values = valuesFor(brief, { summary: '' });

    const output = formatBriefForCopy(brief, values);

    expect(output).not.toContain('Create a small business website.');
    expect(output).toContain('1. Pending Decisions');
    expect(output).toContain('\n- Summary\n');
  });

  it('does not repeat labels already present in edited values', () => {
    const brief = createBrief({
      budget: { status: 'confirmed', value: 'Budget is ₹15,000.' },
      timeline: { status: 'confirmed', value: 'Deadline: 30 June.' },
    });

    const output = formatBriefForCopy(brief, valuesFor(brief));

    expect(output).toContain('Budget is ₹15,000.');
    expect(output).toContain('Deadline: 30 June.');
    expect(output).not.toContain('Budget: Budget');
    expect(output).not.toContain('Deadline: Deadline');
  });

  it('uses Hinglish headings without translating user-provided content', () => {
    const brief = createBrief({
      summary: {
        status: 'confirmed',
        value: 'Build a booking website for Sunrise Clinic.',
      },
      functionality: {
        status: 'confirmed',
        value: 'Patients can book and cancel appointments.',
      },
    });
    const values = createEditableBriefValues(brief, 'hinglish');

    const output = formatBriefForCopy(brief, values, 'hinglish');

    expect(output).toContain('1. Project ka Overview');
    expect(output).toContain('2. Zaroori Features');
    expect(output).toContain('3. Baaki Decisions');
    expect(output).toContain('Build a booking website for Sunrise Clinic.');
    expect(output).toContain('Patients can book and cancel appointments.');
    expect(output).not.toContain('To be confirmed');
    expect(output).not.toContain('Baad mein decide karna hai');
  });

  it('keeps approved scope buckets under Pages and Scope when open decisions exist', () => {
    const brief = createBrief({
      summary: { status: 'confirmed', value: 'Build an online store.' },
      scope: {
        status: 'unclear',
        value:
          'Essential:\n- Online store\n\nOptional:\n- Product reviews\n\nDeferred:\n- Mobile app\n\nOpen decisions:\n- Design: The layout needs details.\n\nTo be confirmed',
      },
      design: {
        status: 'unclear',
        value:
          'Needs an answer:\n- The layout needs details.\n\nStill open: To be confirmed',
      },
    });

    const output = formatBriefForCopy(brief, valuesFor(brief));

    expect(output).toContain(`2. Pages and Scope
Essential:
- Online store

Optional:
- Product reviews

Deferred:
- Mobile app`);
    expect(output).toContain(`3. Pending Decisions
- Project name
- Goals
- Who will use it
- What is included:
  - Design: The layout needs details.`);
    expect(output).not.toContain('- What is included:\n  Essential:');
  });

  it('keeps Hinglish approved scope buckets without moving them to Baaki Decisions', () => {
    const brief = createBrief({
      summary: { status: 'confirmed', value: 'Online store banana hai.' },
      scope: {
        status: 'unclear',
        value:
          'Zaroori:\n- Online store\n\nOptional:\n- Reviews\n\nBaad mein:\n- Mobile app\n\nOpen decisions:\n- Design: Layout finalize karna hai\n\nTo be confirmed',
      },
    });
    const values = createEditableBriefValues(brief, 'hinglish');

    const output = formatBriefForCopy(brief, values, 'hinglish');

    expect(output).toContain(`2. Pages aur Scope
Zaroori:
- Online store

Optional:
- Reviews

Baad mein:
- Mobile app`);
    expect(output).toContain(
      `- Kya include hai:\n  - Design: Layout finalize karna hai`,
    );
    expect(output).not.toContain('- Kya include hai:\n  Zaroori:');
  });

  it('preserves manual edits inside approved scope buckets alongside confirmed scope', () => {
    const brief = createBrief({
      summary: { status: 'confirmed', value: 'Build a clinic site.' },
      scope: {
        status: 'confirmed',
        value: 'Essential:\n- Booking form\n\nDeferred:\n- Patient portal',
      },
    });
    const values = valuesFor(brief, {
      scope:
        'Essential:\n- Appointment booking form\n\nDeferred:\n- Patient portal',
    });

    const output = formatBriefForCopy(brief, values);

    expect(output).toContain(`2. Pages and Scope
Essential:
- Appointment booking form

Deferred:
- Patient portal`);
    expect(output).not.toContain('- What is included');
  });
});

describe('formatDeliverablesForCopy', () => {
  it('numbers deliverables and preserves edits, details, and completion states', () => {
    const deliverables: EditableDeliverable[] = [
      {
        id: 'deliverable-1',
        name: 'Build the five agreed pages',
        description: 'Home, About, Services, Gallery, and Contact.',
        requirementIds: ['requirement-1'],
        completed: true,
      },
      {
        id: 'deliverable-2',
        name: 'Add the enquiry form',
        description:
          'Include name, phone number, and message fields.\nShow a clear success message after submission.',
        requirementIds: ['requirement-2'],
        completed: false,
      },
    ];

    expect(formatDeliverablesForCopy(deliverables)).toBe(`Work to Complete

1. [x] Build the five agreed pages
  Home, About, Services, Gallery, and Contact.

2. [ ] Add the enquiry form
  Include name, phone number, and message fields.
  Show a clear success message after submission.`);

    expect(formatDeliverablesForCopy(deliverables, 'hinglish')).toContain(
      'Kaam ki Checklist',
    );
  });
});

describe('formatQuestionsForCopy', () => {
  it('groups edited questions by priority without AI rationale or metadata', () => {
    const questions: EditableQuestion[] = [
      question({
        id: 'question-3',
        question: 'Which colours should the design use?',
        priority: 'low',
        suggestedAnswers: [
          { label: 'Use the existing brand colours', tradeoff: null },
          { label: 'Choose a new colour palette', tradeoff: null },
        ],
        requirementIds: ['requirement-3'],
      }),
      question({
        id: 'question-1',
        question: 'What is the final launch date?',
      }),
      question({
        id: 'question-2',
        question: 'Who will provide the product photos?',
        priority: 'medium',
        suggestedAnswers: [],
        requirementIds: ['requirement-2'],
      }),
      question({
        id: 'question-4',
        question: 'What is the final launch date?',
        requirementIds: ['requirement-4'],
      }),
    ];

    const output = formatQuestionsForCopy(questions);

    expect(output).toBe(`Client Questions

Important Questions
1. What is the final launch date?
  - Within one month — Less time for revisions
  - Within two months

Planning Questions
2. Who will provide the product photos?

Preference Questions
3. Which colours should the design use?
  - Use the existing brand colours
  - Choose a new colour palette`);
    expect(output).not.toContain('This affects delivery planning.');
    expect(output).not.toContain('[high]');
    expect(output).not.toContain('question-');
    expect(output.match(/What is the final launch date\?/g)).toHaveLength(1);
  });

  it('formats Hinglish questions while preserving their original wording', () => {
    const output = formatQuestionsForCopy(
      [
        question({
          question: 'Aap website kab launch karna chahte hain?',
          suggestedAnswers: [
            { label: 'Ek month mein', tradeoff: 'Revisions ke liye kam time' },
          ],
        }),
      ],
      'hinglish',
    );

    expect(output).toContain('Client ke Questions\n\nZaroori Questions');
    expect(output).toContain('Aap website kab launch karna chahte hain?');
    expect(output).toContain('Ek month mein — Revisions ke liye kam time');
  });
});

describe('formatScopeProposalForCopy', () => {
  const analysis: AnalyzeResponse = {
    language: 'english',
    originalRequest: 'Build a store with a catalogue and online payments.',
    brief: createBrief(),
    requirements: [
      {
        id: 'requirement-1',
        category: 'scope',
        label: 'Store',
        status: 'confirmed',
        value: 'Build the online store.',
        evidence: [
          {
            source: 'original_request',
            excerpt: 'Build a store',
            startIndex: 0,
            endIndex: 13,
          },
        ],
      },
      {
        id: 'requirement-2',
        category: 'functionality',
        label: 'Payments',
        status: 'confirmed',
        value: 'Accept online payments.',
        evidence: [
          {
            source: 'original_request',
            excerpt: 'online payments',
            startIndex: 35,
            endIndex: 50,
          },
        ],
      },
    ],
    deliverables: [
      {
        id: 'deliverable-1',
        name: 'Online store',
        description: 'Build the online store.',
        requirementIds: ['requirement-1'],
      },
      {
        id: 'deliverable-2',
        name: 'Payment setup',
        description: 'Accept online payments.',
        requirementIds: ['requirement-2'],
      },
    ],
    clarificationQuestions: [],
  };
  const proposal: ScopeNegotiation['proposals'][number] = {
    id: 'proposal-1',
    title: 'Focused launch',
    summary: 'Launch the store first and keep payments optional.',
    priorities: [
      { requirementId: 'requirement-1', priority: 'essential' },
      { requirementId: 'requirement-2', priority: 'deferred' },
    ],
    tradeoffs: [
      {
        benefit: 'The first release stays focused.',
        compromise: 'Payments can be added later.',
      },
    ],
  };

  it('creates a client-ready message from customized priorities', () => {
    const output = formatScopeProposalForCopy(
      analysis,
      proposal,
      [
        { requirementId: 'requirement-1', priority: 'essential' },
        { requirementId: 'requirement-2', priority: 'optional' },
      ],
      'english',
    );

    expect(output).toContain('Proposed Work Plan');
    expect(output).toContain('Originally Requested Work\n- Online store');
    expect(output).toContain(
      'Must Have\n- Online store\n  Build the online store.',
    );
    expect(output).toContain(
      'Nice to Have\n- Payment setup\n  Accept online payments.',
    );
    expect(output).toContain('Later\nNone');
    expect(output).toContain('Status: Draft');
    expect(output).not.toContain('requirement-');
    expect(output).not.toContain('deliverable-');
  });

  it('uses Hinglish headings without rewriting project details', () => {
    const output = formatScopeProposalForCopy(
      analysis,
      proposal,
      proposal.priorities,
      'hinglish',
      undefined,
      'awaiting',
    );

    expect(output).toContain(
      'Zaroor chahiye\n- Online store\n  Build the online store.',
    );
    expect(output).toContain(
      'Baad mein\n- Payment setup\n  Accept online payments.',
    );
    expect(output).toContain('Client Approval ka Wait Hai');
  });

  it('uses manual deliverable edits in the proposed scope', () => {
    const output = formatScopeProposalForCopy(
      analysis,
      proposal,
      proposal.priorities,
      'english',
      [
        {
          ...analysis.deliverables[0]!,
          name: 'Edited launch store',
          description: 'Use the client-approved store wording.',
        },
        {
          ...analysis.deliverables[1]!,
        },
      ],
    );

    expect(output).toContain(
      'Must Have\n- Edited launch store\n  Use the client-approved store wording.',
    );
    expect(output).toContain(
      'Originally Requested Work\n- Online store\n  Build the online store.',
    );
  });
});
