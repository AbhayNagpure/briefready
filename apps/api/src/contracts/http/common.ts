import { z } from 'zod';

export const TO_BE_CONFIRMED = 'To be confirmed' as const;

export const contentLanguageSchema = z.enum(['english', 'hinglish']);

export type ContentLanguage = z.infer<typeof contentLanguageSchema>;

export const nonWhitespaceStringSchema = z
  .string()
  .refine((value) => value.trim().length > 0, {
    message: 'Must contain at least one non-whitespace character',
  });

export const identifierSchema = nonWhitespaceStringSchema.refine(
  (value) => value === value.trim(),
  { message: 'Must not contain leading or trailing whitespace' },
);

export const nonPlaceholderStringSchema = nonWhitespaceStringSchema.refine(
  (value) => value.trim() !== TO_BE_CONFIRMED,
  { message: `Must not use the "${TO_BE_CONFIRMED}" placeholder` },
);
