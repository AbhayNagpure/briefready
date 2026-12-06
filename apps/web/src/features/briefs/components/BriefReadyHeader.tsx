import { Moon, RotateCcw, Sun } from 'lucide-react';

import { Button } from '../../../components/ui/Button';
import type { Theme } from '../../../lib/theme';

type BriefReadyHeaderProps = {
  appearance?: 'default' | 'input';
  onStartNew?: () => void;
  onThemeToggle: () => void;
  theme: Theme;
};

export function BriefReadyHeader({
  appearance = 'default',
  onStartNew,
  onThemeToggle,
  theme,
}: BriefReadyHeaderProps) {
  if (appearance === 'input') {
    return (
      <header className="bg-transparent">
        <div className="mx-auto flex h-16 w-full max-w-screen-xl items-center justify-between px-5 sm:px-8">
          <span
            className="text-xl font-semibold leading-none tracking-[-0.025em] text-foreground sm:text-2xl"
            aria-label="BriefReady"
          >
            Brief<span className="text-accent">Ready.</span>
          </span>

          <div className="flex items-center gap-2">
            {onStartNew ? (
              <Button variant="secondary" onClick={onStartNew}>
                <RotateCcw aria-hidden="true" />
                New brief
              </Button>
            ) : null}

            <ThemeToggle onToggle={onThemeToggle} theme={theme} />
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-10 border-b border-border bg-background">
      <div className="mx-auto flex h-16 w-full max-w-[1440px] items-center justify-between px-5 sm:px-8">
        <span
          className="text-xl font-semibold leading-none tracking-[-0.025em]"
          aria-label="BriefReady"
        >
          Brief<span className="text-accent">Ready.</span>
        </span>

        <div className="flex items-center gap-2">
          {onStartNew ? (
            <Button className="h-9" variant="secondary" onClick={onStartNew}>
              <RotateCcw aria-hidden="true" />
              New brief
            </Button>
          ) : null}
          <ThemeToggle onToggle={onThemeToggle} theme={theme} />
        </div>
      </div>
    </header>
  );
}

type ThemeToggleProps = {
  onToggle: () => void;
  theme: Theme;
};

function ThemeToggle({ onToggle, theme }: ThemeToggleProps) {
  const nextTheme = theme === 'dark' ? 'light' : 'dark';

  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={`Switch to ${nextTheme} mode`}
      title={`Switch to ${nextTheme} mode`}
      onClick={onToggle}
    >
      {theme === 'dark' ? (
        <Sun aria-hidden="true" />
      ) : (
        <Moon aria-hidden="true" />
      )}
    </button>
  );
}
