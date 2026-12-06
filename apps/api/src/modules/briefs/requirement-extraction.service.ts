import {
  GroqIntegrationError,
  requestStructuredJsonCompletion,
} from '../../integrations/groq.js';
import {
  requirementClarificationSystemPrompt,
  requirementExtractionSystemPrompt,
} from './requirement-extraction.prompt.js';
import {
  rawRequirementExtractionJsonSchema,
  rawRequirementExtractionResponseSchema,
  type RawExtractedRequirement,
} from './requirement-extraction-response.schema.js';

const requirementExtractionResponseSchema = {
  name: 'briefready_requirement_extraction',
  description: 'Requirements extracted from a client project request.',
  schema: rawRequirementExtractionJsonSchema,
};

export const extractRequirements = async (
  clientRequest: string,
  clientAnswers: readonly RequirementExtractionClientAnswer[] = [],
): Promise<RawExtractedRequirement[]> => {
  const userMessages = [
    clientRequest,
    ...clientAnswers.map(
      ({ question, answer }) =>
        `Clarification question: ${question}\nClient answer: ${answer}`,
    ),
  ];
  const response = await requestStructuredJsonCompletion({
    systemInstructions:
      clientAnswers.length === 0
        ? requirementExtractionSystemPrompt
        : requirementClarificationSystemPrompt,
    userMessages,
    responseSchema: requirementExtractionResponseSchema,
  });

  const validationResult =
    rawRequirementExtractionResponseSchema.safeParse(response);

  if (!validationResult.success) {
    throw new GroqIntegrationError(
      'MALFORMED_RESPONSE',
      'Groq returned an invalid requirement extraction response',
    );
  }

  return validationResult.data.requirements;
};

export type RequirementExtractionClientAnswer = {
  question: string;
  answer: string;
};
