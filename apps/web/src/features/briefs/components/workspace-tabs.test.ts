import { describe, expect, it } from 'vitest';

import { nextWorkspaceTabIndex } from './workspace-tabs';

describe('workspace tab keyboard navigation', () => {
  it.each([
    [0, 'ArrowRight', 1],
    [4, 'ArrowRight', 0],
    [0, 'ArrowLeft', 4],
    [2, 'Home', 0],
    [2, 'End', 4],
  ] as const)('moves from %i with %s to %i', (current, key, expected) => {
    expect(nextWorkspaceTabIndex(current, key, 5)).toBe(expected);
  });
});
