export interface NumericClaim {
  readonly amount: string;
  readonly currency: string | null;
  readonly unit: string | null;
}

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const TENS_WORDS = 'twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety';
const ONES_WORDS = 'one|two|three|four|five|six|seven|eight|nine';
const SINGLE_NUMBER_WORDS = Object.keys(NUMBER_WORDS).join('|');
const WORD_NUMBER_SOURCE = `(?:(?:${TENS_WORDS})[\\s-]+(?:${ONES_WORDS})|(?:${SINGLE_NUMBER_WORDS}))`;

const UNIT_CANONICAL_MAP: Readonly<Record<string, string>> = {
  '%': 'percent',
  day: 'day',
  days: 'day',
  gb: 'gb',
  hafta: 'week',
  hafte: 'week',
  hour: 'hour',
  hours: 'hour',
  hr: 'hour',
  hrs: 'hour',
  image: 'image',
  images: 'image',
  item: 'item',
  items: 'item',
  kb: 'kb',
  mahina: 'month',
  mahine: 'month',
  mb: 'mb',
  min: 'minute',
  mins: 'minute',
  minute: 'minute',
  minutes: 'minute',
  mo: 'month',
  month: 'month',
  months: 'month',
  mos: 'month',
  ms: 'ms',
  page: 'page',
  pages: 'page',
  percent: 'percent',
  photo: 'photo',
  photograph: 'photo',
  photographs: 'photo',
  photos: 'photo',
  product: 'product',
  products: 'product',
  px: 'px',
  rem: 'rem',
  revision: 'revision',
  revisions: 'revision',
  round: 'round',
  rounds: 'round',
  saal: 'year',
  screen: 'screen',
  screens: 'screen',
  seat: 'seat',
  seats: 'seat',
  sec: 'second',
  second: 'second',
  seconds: 'second',
  secs: 'second',
  section: 'section',
  sections: 'section',
  tb: 'tb',
  tier: 'tier',
  tiers: 'tier',
  user: 'user',
  users: 'user',
  video: 'video',
  videos: 'video',
  week: 'week',
  weeks: 'week',
  wk: 'week',
  wks: 'week',
  year: 'year',
  years: 'year',
  yr: 'year',
  yrs: 'year',
};

const WORD_UNIT_PATTERN = Object.keys(UNIT_CANONICAL_MAP)
  .filter((unit) => unit !== '%')
  .sort((left, right) => right.length - left.length)
  .join('|');

const ORDERED_LIST_PREFIX_PATTERN = /(^|\n)([ \t]*\d{1,2}[.)](?=[ \t]))/gu;

const NON_STRUCTURAL_LOOKAHEAD = new RegExp(
  `(?![.,\\d]|[ \\t]*(?:%|k\\b|m\\b|\\p{Sc}|(?:inr|rs\\.?|usd|eur|gbp|${WORD_UNIT_PATTERN})(?![A-Za-z])))`,
  'iu',
);

const STRUCTURAL_LABEL_PATTERN = new RegExp(
  `(^|[^\\p{L}\\p{N}])(?:phase|option|proposal|alternative|approach|deliverable|track|choice|stage|step|tier|release|part|version|priority|milestone|checklist|bullet)[ \\t-]+#?\\d{1,2}${NON_STRUCTURAL_LOOKAHEAD.source}(?=$|[^\\p{L}\\p{N}])`,
  'giu',
);

const COMPACT_STRUCTURAL_PATTERN = new RegExp(
  `(^|[^\\p{L}\\p{N}])(?:#|v)\\d{1,2}${NON_STRUCTURAL_LOOKAHEAD.source}(?=$|[^\\p{L}\\p{N}])`,
  'giu',
);

const WORD_NUMBER_WITH_UNIT_PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}])(${WORD_NUMBER_SOURCE})([ \\t-]+)(${WORD_UNIT_PATTERN})(?![\\p{L}\\p{N}])`,
  'giu',
);

const NUMERIC_CLAIM_PATTERN = new RegExp(
  `(?:(?<prefixCurrency>(?<![A-Za-z])(?:US\\$|\\p{Sc}|INR(?![A-Za-z])|Rs\\.?(?![A-Za-z])|USD(?![A-Za-z])|EUR(?![A-Za-z])|GBP(?![A-Za-z])))[ \\t]*)?(?<digits>\\d[\\d,]*(?:\\.\\d+)?)(?<scale>[ \\t]*k(?![A-Za-z]))?(?:[ \\t]*(?<suffixCurrency>INR|USD|EUR|GBP|rupees?|dollars?|euros?|pounds?)(?![A-Za-z]))?(?:(?:[ \\t]*(?:\\/|per[ \\t]+|-)[ \\t]*|[ \\t]+)(?<unit>${WORD_UNIT_PATTERN})(?![A-Za-z])|(?<percent>%))?`,
  'giu',
);

const parseWordNumber = (rawWord: string): number | undefined => {
  const parts = rawWord.toLowerCase().split(/[\s-]+/u);
  if (parts.length === 1) {
    return NUMBER_WORDS[parts[0] ?? ''];
  }
  if (parts.length === 2) {
    const tens = NUMBER_WORDS[parts[0] ?? ''];
    const ones = NUMBER_WORDS[parts[1] ?? ''];
    if (tens !== undefined && ones !== undefined) {
      return tens + ones;
    }
  }
  return undefined;
};

const replaceWordNumbersWithUnits = (value: string): string =>
  value.replace(
    WORD_NUMBER_WITH_UNIT_PATTERN,
    (fullMatch, rawWord: string, separator: string, unit: string) => {
      const numericValue = parseWordNumber(rawWord);
      return numericValue === undefined
        ? fullMatch
        : `${numericValue}${separator}${unit}`;
    },
  );

const stripHarmlessStructuralNumbering = (value: string): string =>
  value
    .replace(ORDERED_LIST_PREFIX_PATTERN, '$1')
    .replace(STRUCTURAL_LABEL_PATTERN, '$1')
    .replace(COMPACT_STRUCTURAL_PATTERN, '$1');

const canonicalizeCurrency = (
  rawCurrency: string | undefined,
): string | null => {
  if (rawCurrency === undefined) {
    return null;
  }

  const trimmed = rawCurrency.trim();
  const normalized = trimmed.toLowerCase().replace(/\.$/u, '');
  if (
    trimmed === '₹' ||
    normalized === 'inr' ||
    normalized === 'rs' ||
    normalized === 'rupee' ||
    normalized === 'rupees'
  ) {
    return 'INR';
  }
  if (
    trimmed === '$' ||
    trimmed === 'US$' ||
    normalized === 'usd' ||
    normalized === 'dollar' ||
    normalized === 'dollars'
  ) {
    return 'USD';
  }
  if (
    trimmed === '€' ||
    normalized === 'eur' ||
    normalized === 'euro' ||
    normalized === 'euros'
  ) {
    return 'EUR';
  }
  if (
    trimmed === '£' ||
    normalized === 'gbp' ||
    normalized === 'pound' ||
    normalized === 'pounds'
  ) {
    return 'GBP';
  }
  return trimmed;
};

const canonicalizeUnit = (
  rawUnit: string | undefined,
  percent: string | undefined,
): string | null => {
  if (percent !== undefined) {
    return 'percent';
  }
  if (rawUnit === undefined) {
    return null;
  }
  return UNIT_CANONICAL_MAP[rawUnit.trim().toLowerCase()] ?? null;
};

const normalizeNumericAmount = (
  rawDigits: string,
  hasCurrency: boolean,
  hasKSuffix: boolean,
): string | null => {
  const cleaned = rawDigits.replaceAll(',', '');
  if (hasKSuffix && !hasCurrency) {
    const [integerPart = '0', fractionalPart = ''] = cleaned.split('.');
    if (fractionalPart.length > 0) {
      return `${integerPart}.${fractionalPart}`;
    }
    return integerPart.replace(/^0+(?=\d)/u, '');
  }

  const scaleZeros = hasKSuffix && hasCurrency ? 3 : 0;
  const [rawInteger = '0', rawFraction = ''] = cleaned.split('.');
  let combinedDigits = rawInteger;
  let remainingFraction = rawFraction;

  if (scaleZeros > 0) {
    const shifted = remainingFraction
      .slice(0, scaleZeros)
      .padEnd(scaleZeros, '0');
    combinedDigits = `${rawInteger}${shifted}`;
    remainingFraction = remainingFraction.slice(scaleZeros);
  }

  const normalizedInteger = combinedDigits.replace(/^0+(?=\d)/u, '') || '0';
  const normalizedFraction = remainingFraction.replace(/0+$/u, '');
  return normalizedFraction.length > 0
    ? `${normalizedInteger}.${normalizedFraction}`
    : normalizedInteger;
};

export const normalizePunctuationAndSpaces = (value: string): string =>
  value
    .replace(/[\u00a0\u1680\u2000-\u200b\u202f\u205f\u3000]/gu, ' ')
    .replace(/[\u2010\u2011\u2012\u2013]/gu, '-');

const extractNumericClaims = (
  value: string,
  options: { stripStructural: boolean },
): NumericClaim[] => {
  const canonicalText = normalizePunctuationAndSpaces(value);
  const cleaned = options.stripStructural
    ? stripHarmlessStructuralNumbering(canonicalText)
    : canonicalText;
  const normalizedInput = replaceWordNumbersWithUnits(cleaned);
  const claims: NumericClaim[] = [];

  for (const match of normalizedInput.matchAll(NUMERIC_CLAIM_PATTERN)) {
    const groups = match.groups;
    if (groups?.digits === undefined) {
      continue;
    }

    const currency =
      canonicalizeCurrency(groups.prefixCurrency) ??
      canonicalizeCurrency(groups.suffixCurrency);
    const hasKSuffix = groups.scale !== undefined;
    const amount = normalizeNumericAmount(
      groups.digits,
      currency !== null,
      hasKSuffix,
    );
    if (amount === null) {
      continue;
    }

    claims.push({
      amount,
      currency,
      unit: canonicalizeUnit(groups.unit, groups.percent),
    });
  }

  return claims;
};

const claimSupportedByKnown = (
  generated: NumericClaim,
  knownClaims: readonly NumericClaim[],
): boolean =>
  knownClaims.some((known) => {
    if (generated.amount !== known.amount) {
      return false;
    }

    if (generated.unit !== known.unit) {
      return false;
    }

    if (generated.currency === known.currency) {
      return true;
    }

    return generated.currency === null && known.currency !== null;
  });

export const countUnsupportedNumericClaims = (
  knownProjectText: string,
  generatedText: string,
): number => {
  const allowedClaims = extractNumericClaims(knownProjectText, {
    stripStructural: false,
  });
  const generatedClaims = extractNumericClaims(generatedText, {
    stripStructural: true,
  });

  return generatedClaims.filter(
    (claim) => !claimSupportedByKnown(claim, allowedClaims),
  ).length;
};

export const introducesUnsupportedNumericClaims = (
  knownProjectText: string,
  generatedText: string,
): boolean =>
  countUnsupportedNumericClaims(knownProjectText, generatedText) > 0;
