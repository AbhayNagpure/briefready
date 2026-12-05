import { extractRequirements } from './requirement-extraction.service.js';

const syntheticClientRequest = `Build a fictional appointment-booking website for a demonstration clinic. Patients must be able to book and cancel appointments. Use a calm blue visual style. The clinic will provide all written content. The budget and required launch date have not been decided.`;

const requirements = await extractRequirements(syntheticClientRequest);

const statusCounts = requirements.reduce(
  (counts, requirement) => {
    counts[requirement.status] += 1;
    return counts;
  },
  { confirmed: 0, unclear: 0, missing: 0 },
);

console.log('Requirement extraction smoke test succeeded');
console.log(
  JSON.stringify(
    {
      requirementCount: requirements.length,
      statusCounts,
    },
    null,
    2,
  ),
);
