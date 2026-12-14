import { describe, expect, it } from 'vitest';

import { nextWorkspaceTabIndex } from './workspace-tabs';

describe('workspace tab keyboard navigation', () => {
  it.each([
    [0, 'ArrowRight', 1],
    [2, 'ArrowRight', 0],
    [0, 'ArrowLeft', 2],
    [1, 'Home', 0],
    [1, 'End', 2],
  ] as const)(
    'moves across 3 tabs from %i with %s to %i',
    (current, key, expected) => {
      expect(nextWorkspaceTabIndex(current, key, 3)).toBe(expected);
    },
  );
});
