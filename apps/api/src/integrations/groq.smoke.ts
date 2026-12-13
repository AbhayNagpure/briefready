import {
  requestStructuredJsonCompletion,
  StructuredCompletionError,
} from './structured-completion.js';

const response = await requestStructuredJsonCompletion({
  systemInstructions: 'Return only the requested structured JSON.',
  userMessages: ['Return a short greeting for a fictional test user.'],
  responseSchema: {
    name: 'briefready_smoke_test',
    schema: {
      type: 'object',
      properties: {
        greeting: { type: 'string' },
      },
      required: ['greeting'],
      additionalProperties: false,
    },
  },
});

if (
  typeof response !== 'object' ||
  response === null ||
  !('greeting' in response) ||
  typeof response.greeting !== 'string'
) {
  throw new StructuredCompletionError(
    'MALFORMED_RESPONSE',
    'Groq smoke test returned an unexpected response shape',
  );
}

console.log('Groq smoke test succeeded');
