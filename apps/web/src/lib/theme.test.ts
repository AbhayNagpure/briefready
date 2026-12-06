import { describe, expect, it } from 'vitest';

import { resolveTheme } from './theme';

describe('resolveTheme', () => {
  it('uses dark mode by default', () => {
    expect(resolveTheme(null)).toBe('dark');
    expect(resolveTheme(undefined)).toBe('dark');
    expect(resolveTheme('unsupported')).toBe('dark');
  });

  it('restores a saved light theme', () => {
    expect(resolveTheme('light')).toBe('light');
  });
});
