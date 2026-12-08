import { describe, expect, it } from 'vitest';

import { resolveLanguage, uiCopy } from './language';

describe('language preferences', () => {
  it('uses English by default and rejects unknown saved values', () => {
    expect(resolveLanguage(null)).toBe('english');
    expect(resolveLanguage(undefined)).toBe('english');
    expect(resolveLanguage('hindi')).toBe('english');
  });

  it('restores a saved Hinglish preference', () => {
    expect(resolveLanguage('hinglish')).toBe('hinglish');
  });

  it('keeps both role experiences available in both languages', () => {
    expect(uiCopy.english.role.freelancer.buttonLabel).toBe('Analyze request');
    expect(uiCopy.hinglish.role.freelancer.buttonLabel).toBe(
      'Request check karein',
    );
    expect(uiCopy.hinglish.role.client.exampleRequest).not.toBe(
      uiCopy.hinglish.role.freelancer.exampleRequest,
    );
    expect(uiCopy.hinglish.requirements.pendingValue).toBe(
      'Baad mein decide karna hai',
    );
    expect(uiCopy.english.output.answerQuestions()).toBe('Answer questions');
    expect(uiCopy.hinglish.output.answerQuestions()).toBe(
      'Questions ka answer dein',
    );
    expect(uiCopy.english.output.groupProgress(2, 3)).toBe('2 of 3 ready');
    expect(uiCopy.hinglish.output.groupProgress(2, 3)).toBe(
      '3 mein se 2 ready',
    );
    expect(uiCopy.hinglish.clarification.writeOwnAnswer).toBe(
      'Apna answer likhein',
    );
    expect(uiCopy.english.dialog.keepEditing).toBe('Keep brief');
    expect(uiCopy.hinglish.dialog.keepEditing).toBe('Brief rakhein');
  });
});
