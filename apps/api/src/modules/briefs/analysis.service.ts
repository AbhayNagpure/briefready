import {
  analyzeResponseSchema,
  type AnalyzeResponse,
} from '../../contracts/http/analyze.js';
import { buildStructuredBrief } from './brief-builder.service.js';
import { validateRequirementEvidence } from './evidence-validation.service.js';
import { extractRequirements } from './requirement-extraction.service.js';

export const analyzeClientRequest = async (
  clientRequest: string,
): Promise<AnalyzeResponse> => {
  const extractedRequirements = await extractRequirements(clientRequest);
  const validatedRequirements = validateRequirementEvidence(
    clientRequest,
    extractedRequirements,
  );
  const analysis = buildStructuredBrief(validatedRequirements);

  return analyzeResponseSchema.parse(analysis);
};
