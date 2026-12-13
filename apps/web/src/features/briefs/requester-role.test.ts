import { describe, expect, it } from 'vitest';

import {
  requesterRoleContent,
  shouldConfirmExampleReplacement,
} from './requester-role';

describe('requester role content', () => {
  it('provides the approved freelancer experience', () => {
    expect(requesterRoleContent.freelancer).toMatchObject({
      heading: 'Clarity before you build.',
      subtitle: "Turn your client's words into a clear project plan.",
      placeholder: "Paste your client's request here...",
      buttonLabel: 'Analyze request',
    });
  });

  it('provides the approved client experience', () => {
    expect(requesterRoleContent.client).toMatchObject({
      heading: "Let's plan your project.",
      subtitle:
        "Tell us what you want to build. We'll help you work out the details.",
      placeholder: 'Describe what you want to build in your own words...',
      buttonLabel: 'Create my brief',
    });
  });

  it('uses relevant, distinct examples and helper text', () => {
    expect(requesterRoleContent.freelancer.exampleRequest).not.toBe(
      requesterRoleContent.client.exampleRequest,
    );
    expect(requesterRoleContent.freelancer.helperText).not.toBe('');
    expect(requesterRoleContent.client.helperText).not.toBe('');
  });

  it('requires confirmation before replacing existing input with an example', () => {
    const example = requesterRoleContent.freelancer.exampleRequest;

    expect(shouldConfirmExampleReplacement('', example)).toBe(false);
    expect(shouldConfirmExampleReplacement('   ', example)).toBe(false);
    expect(shouldConfirmExampleReplacement(example, example)).toBe(false);
    expect(
      shouldConfirmExampleReplacement('Keep my existing request', example),
    ).toBe(true);
  });
});
