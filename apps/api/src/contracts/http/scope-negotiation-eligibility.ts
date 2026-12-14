import type { AnalyzeResponse } from './analyze.js';

const scopeDeliverableCategories = new Set([
  'project_overview',
  'scope',
  'functionality',
  'design',
  'technical',
]);

const normalizeScopeText = (value: string): string =>
  value
    .normalize('NFKC')
    .toLocaleLowerCase('en-IN')
    .replace(/\s+/gu, ' ')
    .trim();

const fieldEntries = (value: string): ReadonlySet<string> =>
  new Set(
    value
      .split(/\r?\n/gu)
      .map((entry) =>
        normalizeScopeText(entry).replace(/^(?:[-*•]\s*|confirmed:\s*)/u, ''),
      )
      .filter((entry) => entry.length > 0),
  );

/**
 * Scope negotiation can reprioritize confirmed implementation work only.
 * Constraints, responsibilities and exclusions stay visible in the brief but
 * never become selectable deliverables.
 */
export const scopeNegotiableRequirementIds = (
  analysis: AnalyzeResponse,
): Set<string> => {
  const requirementsById = new Map(
    analysis.requirements.map((requirement) => [requirement.id, requirement]),
  );
  const exclusions =
    analysis.brief.exclusions.status === 'missing'
      ? new Set<string>()
      : fieldEntries(analysis.brief.exclusions.value);
  const constraints =
    analysis.brief.constraints.status === 'missing'
      ? new Set<string>()
      : fieldEntries(analysis.brief.constraints.value);

  return new Set(
    analysis.deliverables.flatMap(({ requirementIds }) =>
      requirementIds.filter((requirementId) => {
        const requirement = requirementsById.get(requirementId);
        if (
          requirement === undefined ||
          requirement.status !== 'confirmed' ||
          !scopeDeliverableCategories.has(requirement.category)
        ) {
          return false;
        }

        const normalizedValue = normalizeScopeText(requirement.value);
        return (
          !exclusions.has(normalizedValue) && !constraints.has(normalizedValue)
        );
      }),
    ),
  );
};
