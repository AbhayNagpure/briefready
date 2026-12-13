import { describe, expect, it } from 'vitest';

import { resolveLanguage, uiCopy } from './language';

describe('language preferences', () => {
  it('uses everyday workspace terminology without changing internal keys', () => {
    expect(uiCopy.english.output.deliverables).toBe('Work to Complete');
    expect(uiCopy.english.output.scopePlan).toBe('Decide What to Include');
    expect(uiCopy.english.output.readiness).toBe('Ready to Start?');
    expect(uiCopy.english.readiness.criteria).toBe('Completion Checklist');
    expect(
      ['essential', 'optional', 'deferred'].map(
        (key) =>
          uiCopy.english.negotiation[
            key as 'essential' | 'optional' | 'deferred'
          ],
      ),
    ).toEqual(['Must Have', 'Nice to Have', 'Later']);
    expect(uiCopy.hinglish.output.scopePlan).toBe('Kya shamil karein?');
    expect(uiCopy.hinglish.negotiation.optional).toBe('Ho toh achha hai');
  });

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
    expect(uiCopy.english.clarification.reviewUpdatedBrief).toBe(
      'Review updated brief',
    );
    expect(uiCopy.english.errors.clarification['interview-answer']).toContain(
      'safely apply',
    );
    expect(
      uiCopy.english.errors.clarification['interview-state'],
    ).not.toContain('No more questions');
    expect(uiCopy.english.dialog.keepEditing).toBe('Keep brief');
    expect(uiCopy.hinglish.dialog.keepEditing).toBe('Brief rakhein');
  });
});
