import {
  analyzeResponseSchema,
  type AnalyzeResponse,
} from '../../contracts/http/analyze.js';
import type { ContentLanguage } from '../../contracts/http/common.js';
import { buildStructuredBrief } from './brief-builder.service.js';
import { validateRequirementEvidence } from './evidence-validation.service.js';
import { extractRequirements } from './requirement-extraction.service.js';

export const analyzeClientRequest = async (
  clientRequest: string,
  language: ContentLanguage = 'english',
): Promise<AnalyzeResponse> => {
  const extractedRequirements = await extractRequirements(
    clientRequest,
    [],
    language,
  );
  const validatedRequirements = validateRequirementEvidence(
    clientRequest,
    extractedRequirements,
    [],
    language,
  );
  const analysis = buildStructuredBrief(validatedRequirements, language);

  return analyzeResponseSchema.parse(analysis);
};
