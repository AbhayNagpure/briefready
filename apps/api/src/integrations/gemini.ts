import type {
  ProviderCompletionResult,
  StructuredCompletionProvider,
} from './structured-completion.js';

const GEMINI_API_URL =
  'https://generativelanguage.googleapis.com/v1beta/models';
const UNSUPPORTED_JSON_SCHEMA_KEYWORDS = new Set([
  'contains',
  'maxContains',
  'maxLength',
  'maxProperties',
  'minContains',
  'minLength',
  'minProperties',
  'uniqueItems',
]);
const MAX_GEMINI_ARRAY_BOUND = 10;

interface GeminiProviderOptions {
  readonly apiKey: string;
  readonly model: string;
  readonly fetchImplementation?: typeof fetch;
}

type ProviderFailureCode = Extract<
  ProviderCompletionResult,
  { readonly ok: false }
>['code'];

const failure = (
  code: ProviderFailureCode,
  message: string,
  retryAfter?: string,
): ProviderCompletionResult => ({
  ok: false,
  code,
  message,
  ...(retryAfter === undefined ? {} : { retryAfter }),
});

export const adaptSchemaForGemini = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(adaptSchemaForGemini);
  }
  if (typeof value !== 'object' || value === null) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value)
      .filter(
        ([key, child]) =>
          !UNSUPPORTED_JSON_SCHEMA_KEYWORDS.has(key) &&
          !(
            key === 'maxItems' &&
            typeof child === 'number' &&
            child > MAX_GEMINI_ARRAY_BOUND
          ),
      )
      .map(([key, child]) => [key, adaptSchemaForGemini(child)]),
  );
};

const httpFailure = (response: Response): ProviderCompletionResult => {
  const retryAfter = response.headers.get('retry-after')?.trim() || undefined;

  if (response.status === 401) {
    return failure('AUTHENTICATION_ERROR', 'Gemini authentication failed');
  }
  if (response.status === 403) {
    return failure('PERMISSION_ERROR', 'Gemini denied the request');
  }
  if (response.status === 429) {
    return failure(
      'RATE_LIMIT_ERROR',
      'Gemini rate limit exceeded',
      retryAfter,
    );
  }
  if (response.status === 408) {
    return failure('TIMEOUT_ERROR', 'Gemini request timed out', retryAfter);
  }
  if (response.status === 409 || response.status >= 500) {
    return failure(
      'PROVIDER_UNAVAILABLE',
      'Gemini is temporarily unavailable',
      retryAfter,
    );
  }
  return failure('PROVIDER_ERROR', 'Gemini rejected the request');
};

const objectValue = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : undefined;

const numericValue = (value: unknown): number | undefined =>
  typeof value === 'number' ? value : undefined;

const parseGeminiResponse = (value: unknown): ProviderCompletionResult => {
  const response = objectValue(value);
  const candidates = response?.candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return failure('EMPTY_RESPONSE', 'Gemini returned an empty response');
  }

  const candidate = objectValue(candidates[0]);
  if (candidate?.finishReason !== 'STOP') {
    return failure(
      'MALFORMED_RESPONSE',
      'Gemini did not complete the structured response',
    );
  }

  const content = objectValue(candidate.content);
  const parts = content?.parts;
  if (!Array.isArray(parts)) {
    return failure(
      'MALFORMED_RESPONSE',
      'Gemini returned a malformed response',
    );
  }

  const text = parts
    .map((part) => objectValue(part)?.text)
    .filter((part): part is string => typeof part === 'string')
    .join('');
  if (text.trim().length === 0) {
    return failure('EMPTY_RESPONSE', 'Gemini returned an empty response');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return failure('MALFORMED_RESPONSE', 'Gemini returned malformed JSON');
  }

  const usage = objectValue(response?.usageMetadata);
  return {
    ok: true,
    value: parsed,
    ...(usage === undefined
      ? {}
      : {
          usage: {
            promptTokens: numericValue(usage.promptTokenCount),
            completionTokens: numericValue(usage.candidatesTokenCount),
            totalTokens: numericValue(usage.totalTokenCount),
          },
        }),
  };
};

export const createGeminiProvider = ({
  apiKey,
  model,
  fetchImplementation = fetch,
}: GeminiProviderOptions): StructuredCompletionProvider => ({
  name: 'gemini',
  model,
  async complete(request, signal) {
    const modelId = model.startsWith('models/') ? model.slice(7) : model;

    try {
      const response = await fetchImplementation(
        `${GEMINI_API_URL}/${encodeURIComponent(modelId)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: request.systemInstructions }],
            },
            contents: [
              {
                role: 'user',
                parts: request.userMessages.map((text) => ({ text })),
              },
            ],
            generationConfig: {
              responseMimeType: 'application/json',
              responseJsonSchema: adaptSchemaForGemini(
                request.responseSchema.schema,
              ),
            },
          }),
          signal,
        },
      );

      if (!response.ok) {
        return httpFailure(response);
      }

      try {
        return parseGeminiResponse(await response.json());
      } catch {
        return failure(
          'MALFORMED_RESPONSE',
          'Gemini returned a malformed response',
        );
      }
    } catch (error) {
      if (
        signal.aborted ||
        (error instanceof Error && error.name === 'AbortError')
      ) {
        return failure('TIMEOUT_ERROR', 'Gemini request timed out');
      }
      return failure('PROVIDER_UNAVAILABLE', 'Gemini connection failed');
    }
  },
});
