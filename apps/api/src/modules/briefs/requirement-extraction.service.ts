import {
  GroqIntegrationError,
  requestStructuredJsonCompletion,
} from '../../integrations/groq.js';
import {
  buildRequirementClarificationSystemPrompt,
  buildRequirementExtractionSystemPrompt,
} from './requirement-extraction.prompt.js';
import type { ContentLanguage } from '../../contracts/http/common.js';
import {
  rawRequirementExtractionJsonSchema,
  rawRequirementExtractionResponseSchema,
  type RawExtractedRequirement,
} from './requirement-extraction-response.schema.js';

const requirementExtractionResponseSchema = {
  name: 'briefready_requirement_extraction',
  schema: rawRequirementExtractionJsonSchema,
};

export const extractRequirements = async (
  clientRequest: string,
  clientAnswers: readonly RequirementExtractionClientAnswer[] = [],
  language: ContentLanguage = 'english',
): Promise<RawExtractedRequirement[]> => {
  const formatClientAnswer = ({
    question,
    answer,
  }: RequirementExtractionClientAnswer) =>
    language === 'hinglish'
      ? `Sawaal: ${question}\nClient ka answer: ${answer}`
      : `Clarification question: ${question}\nClient answer: ${answer}`;
  const userMessages = [
    clientRequest,
    ...clientAnswers.map(formatClientAnswer),
  ];
  const response = await requestStructuredJsonCompletion({
    systemInstructions:
      clientAnswers.length === 0
        ? buildRequirementExtractionSystemPrompt(language)
        : buildRequirementClarificationSystemPrompt(language),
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
