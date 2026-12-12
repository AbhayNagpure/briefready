const normalizedNumericClaims = (value: string): Set<string> =>
  new Set(
    [...value.matchAll(/(?:\p{Sc}\s*)?\d[\d,]*(?:\.\d+)?/gu)].map(([match]) =>
      match.replace(/[\s,]/gu, ''),
    ),
  );

export const introducesUnsupportedNumericClaims = (
  knownProjectText: string,
  generatedText: string,
): boolean => {
  const allowedClaims = normalizedNumericClaims(knownProjectText);
  const generatedClaims = normalizedNumericClaims(generatedText);

  return [...generatedClaims].some((claim) => !allowedClaims.has(claim));
};
