import { z } from 'zod';

export const TO_BE_CONFIRMED = 'To be confirmed' as const;

export const nonWhitespaceStringSchema = z
  .string()
  .refine((value) => value.trim().length > 0, {
    message: 'Must contain at least one non-whitespace character',
  });

export const identifierSchema = nonWhitespaceStringSchema;
