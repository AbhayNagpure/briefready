import {
  GroqIntegrationError,
  requestStructuredJsonCompletion,
} from '../../integrations/groq.js';
import { requirementExtractionSystemPrompt } from './requirement-extraction.prompt.js';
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
): Promise<RawExtractedRequirement[]> => {
  const response = await requestStructuredJsonCompletion({
    systemInstructions: requirementExtractionSystemPrompt,
    userMessages: [clientRequest],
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
