import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

const requestStructuredJsonCompletionMock = vi.hoisted(() => vi.fn());

vi.mock('./integrations/structured-completion.js', async (importOriginal) => {
  const integration =
    await importOriginal<
      typeof import('./integrations/structured-completion.js')
    >();

  return {
    ...integration,
    requestStructuredJsonCompletion: requestStructuredJsonCompletionMock,
  };
});

import {
  analyzeResponseSchema,
  MAX_REQUEST_LENGTH,
} from './contracts/http/analyze.js';
import { apiErrorResponseSchema } from './contracts/http/errors.js';
import { StructuredCompletionError as GroqIntegrationError } from './integrations/structured-completion.js';
import app from './app.js';

const clientRequest =
  'Build a five-page portfolio website. Include a contact form. Do not include user accounts. The client will provide copy. The launch date is flexible.';

const extractedResponse = {
  requirements: [
    {
      category: 'project_overview',
      kind: 'requirement',
      basis: 'explicit_requirement',
      statement: 'Build a portfolio website.',
      status: 'confirmed',
      sourceQuotations: ['Build a five-page portfolio website.'],
      suggestedClarificationQuestion: null,
    },
    {
      category: 'scope',
      kind: 'requirement',
      basis: 'explicit_requirement',
      statement: 'The website will contain five pages.',
      status: 'confirmed',
      sourceQuotations: ['Build a five-page portfolio website.'],
      suggestedClarificationQuestion: null,
    },
    {
      category: 'functionality',
      kind: 'requirement',
      basis: 'explicit_requirement',
      statement: 'Include a contact form.',
      status: 'confirmed',
      sourceQuotations: ['Include a contact form.'],
      suggestedClarificationQuestion: null,
    },
    {
      category: 'scope',
      kind: 'exclusion',
      basis: 'explicit_exclusion',
      statement: 'User accounts are excluded.',
      status: 'confirmed',
      sourceQuotations: ['Do not include user accounts.'],
      suggestedClarificationQuestion: null,
    },
    {
      category: 'responsibilities',
      kind: 'requirement',
      basis: 'explicit_requirement',
      statement: 'The client will provide copy.',
      status: 'confirmed',
      sourceQuotations: ['The client will provide copy.'],
      suggestedClarificationQuestion: null,
    },
    {
      category: 'timeline',
      kind: 'requirement',
      basis: 'unresolved_decision',
      statement: 'The launch date is flexible.',
      status: 'unclear',
      sourceQuotations: ['The launch date is flexible.'],
      suggestedClarificationQuestion: {
        question: 'What is the required launch date?',
        whyItMatters: 'The date affects delivery planning.',
        suggestedAnswers: [
          { label: 'Use a fixed launch date', tradeoff: null },
          { label: 'Use a flexible launch window', tradeoff: null },
          { label: 'No launch deadline', tradeoff: null },
        ],
        priority: 'high',
      },
    },
    {
      category: 'success_criteria',
      kind: 'requirement',
      basis: 'missing_decision',
      statement: 'Acceptance criteria are not specified.',
      status: 'missing',
      sourceQuotations: [],
      suggestedClarificationQuestion: {
        question: 'What are the acceptance criteria?',
        whyItMatters: 'This answer defines final approval.',
        suggestedAnswers: [
          { label: 'Approve against an agreed checklist', tradeoff: null },
          { label: 'Approve after a client review', tradeoff: null },
          { label: 'Approve after user testing', tradeoff: null },
        ],
        priority: 'high',
      },
    },
  ],
} as const;

describe('POST /api/briefs/analyze', () => {
  let server: ReturnType<typeof app.listen>;
  let baseUrl: string;

  beforeAll(async () => {
    server = app.listen(0, '127.0.0.1');

    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });

    const address = server.address();

    if (address === null || typeof address === 'string') {
      throw new Error('Test server did not bind to a TCP port');
    }

    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }

          resolve();
        });
      }),
  );

  beforeEach(() => {
    requestStructuredJsonCompletionMock.mockReset();
  });

  it('returns a validated analysis from a mocked AI response', async () => {
    requestStructuredJsonCompletionMock.mockResolvedValue(extractedResponse);

    const response = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ request: clientRequest }),
    });
    const body: unknown = await response.json();

    expect(response.status).toBe(200);
    expect(analyzeResponseSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({
      brief: {
        exclusions: {
          status: 'confirmed',
          value: 'User accounts are excluded.',
        },
      },
      deliverables: [
        { requirementIds: ['requirement-1'] },
        { requirementIds: ['requirement-2'] },
        { requirementIds: ['requirement-3'] },
      ],
    });
    expect(body).toMatchObject({ originalRequest: clientRequest });
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledOnce();
  });

  it('returns the Round 1 overview as a deliverable and preserves the original request', async () => {
    const roundOneRequest =
      'I need a modern portfolio website to showcase my video editing work.';
    requestStructuredJsonCompletionMock.mockResolvedValue({
      requirements: [
        {
          category: 'project_overview',
          kind: 'requirement',
          basis: 'explicit_requirement',
          statement:
            'A portfolio website is required to showcase the client’s video editing work.',
          status: 'confirmed',
          sourceQuotations: [
            'I need a modern portfolio website to showcase my video editing work.',
          ],
          suggestedClarificationQuestion: null,
        },
        {
          category: 'design',
          kind: 'requirement',
          basis: 'ambiguous_preference',
          statement: 'The requested modern design direction is undefined.',
          status: 'unclear',
          sourceQuotations: ['modern'],
          suggestedClarificationQuestion: {
            question: 'What observable design characteristics define modern?',
            whyItMatters: 'This answer guides the design.',
            suggestedAnswers: [
              {
                label: 'Use a clean layout with neutral colours',
                tradeoff: null,
              },
              {
                label: 'Use a bold layout with large visuals',
                tradeoff: null,
              },
              { label: 'Match an existing brand style', tradeoff: null },
            ],
            priority: 'low',
          },
        },
      ],
    });

    const response = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ request: roundOneRequest }),
    });
    const body: unknown = await response.json();
    const parsedBody = analyzeResponseSchema.parse(body);

    expect(response.status).toBe(200);
    expect(parsedBody.originalRequest).toBe(roundOneRequest);
    expect(parsedBody.deliverables).toContainEqual(
      expect.objectContaining({ requirementIds: ['requirement-1'] }),
    );
    expect(parsedBody.requirements).toContainEqual(
      expect.objectContaining({
        id: 'requirement-2',
        category: 'design',
        status: 'unclear',
      }),
    );
    expect(parsedBody.clarificationQuestions.length).toBeGreaterThan(0);
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledWith(
      expect.objectContaining({ userMessages: [roundOneRequest] }),
    );
  });

  it('rejects invalid input before calling the provider', async () => {
    const response = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ request: '   ' }),
    });
    const body: unknown = await response.json();

    expect(response.status).toBe(400);
    expect(apiErrorResponseSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The request body is invalid.',
      },
    });
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });

  it('accepts and preserves a request at exactly the maximum length', async () => {
    const request = ` ${'A'.repeat(MAX_REQUEST_LENGTH - 2)} `;
    requestStructuredJsonCompletionMock.mockResolvedValue(extractedResponse);

    const response = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ request }),
    });
    const body = analyzeResponseSchema.parse(await response.json());

    expect(response.status).toBe(200);
    expect(body.originalRequest).toBe(request);
    expect(requestStructuredJsonCompletionMock).toHaveBeenCalledWith(
      expect.objectContaining({ userMessages: [request] }),
    );
  });

  it('rejects a request above the maximum length before calling the provider', async () => {
    const response = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        request: 'A'.repeat(MAX_REQUEST_LENGTH + 1),
      }),
    });
    const body: unknown = await response.json();

    expect(response.status).toBe(400);
    expect(body).toMatchObject({
      error: {
        code: 'VALIDATION_ERROR',
        details: [
          {
            path: ['request'],
            message: 'Request must be 30,000 characters or fewer',
          },
        ],
      },
    });
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });

  it('rejects malformed JSON with a sanitized error', async () => {
    const response = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"request":',
    });
    const body: unknown = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: {
        code: 'BAD_REQUEST',
        message: 'The request body must contain valid JSON.',
      },
    });
    expect(requestStructuredJsonCompletionMock).not.toHaveBeenCalled();
  });

  it('returns a sanitized service error for provider failures', async () => {
    requestStructuredJsonCompletionMock.mockRejectedValue(
      new GroqIntegrationError(
        'RATE_LIMIT_ERROR',
        'Sensitive provider diagnostic',
        23,
      ),
    );

    const response = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ request: clientRequest }),
    });
    const body: unknown = await response.json();

    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('23');
    expect(body).toEqual({
      error: {
        code: 'UPSTREAM_RATE_LIMITED',
        message: 'The AI service is busy. Please wait briefly and try again.',
      },
    });
    expect(JSON.stringify(body)).not.toContain('Sensitive provider diagnostic');
  });

  it('distinguishes a provider timeout without exposing diagnostics', async () => {
    requestStructuredJsonCompletionMock.mockRejectedValue(
      new GroqIntegrationError('TIMEOUT_ERROR', 'Sensitive timeout detail', 7),
    );

    const response = await fetch(`${baseUrl}/api/briefs/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ request: clientRequest }),
    });
    const body: unknown = await response.json();

    expect(response.status).toBe(504);
    expect(response.headers.get('retry-after')).toBe('7');
    expect(body).toEqual({
      error: {
        code: 'UPSTREAM_TIMEOUT',
        message: 'The AI service took too long to respond. Please try again.',
      },
    });
    expect(JSON.stringify(body)).not.toContain('Sensitive timeout detail');
  });
});
