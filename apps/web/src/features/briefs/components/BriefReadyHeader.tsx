import { Moon, RotateCcw, Sun } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '../../../components/ui/Button';
import { uiCopy, type ContentLanguage } from '../../../lib/language';
import type { Theme } from '../../../lib/theme';

type BriefReadyHeaderProps = {
  appearance?: 'default' | 'input';
  language: ContentLanguage;
  onLanguageChange: (language: ContentLanguage) => void;
  onStartNew?: () => void;
  onThemeToggle: () => void;
  startNewConfirmation?: ReactNode;
  theme: Theme;
};

export function BriefReadyHeader({
  appearance = 'default',
  language,
  onLanguageChange,
  onStartNew,
  onThemeToggle,
  startNewConfirmation,
  theme,
}: BriefReadyHeaderProps) {
  const copy = uiCopy[language];

  if (appearance === 'input') {
    return (
      <header className="bg-transparent">
        <div className="mx-auto flex h-16 w-full max-w-[760px] items-center justify-between gap-2 px-3 sm:px-8">
          <span
            className="text-lg font-semibold leading-none tracking-[-0.025em] text-foreground sm:text-2xl"
            aria-label="BriefReady"
          >
            Brief<span className="text-accent">Ready.</span>
          </span>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <LanguageSelector language={language} onChange={onLanguageChange} />
            {onStartNew ? (
              <div className="relative">
                <Button variant="secondary" onClick={onStartNew}>
                  <RotateCcw aria-hidden="true" />
                  {copy.header.newBrief}
                </Button>
                {startNewConfirmation}
              </div>
            ) : null}

            <ThemeToggle
              language={language}
              onToggle={onThemeToggle}
              theme={theme}
            />
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background">
      <div className="mx-auto flex h-16 w-full max-w-[1440px] items-center justify-between gap-2 px-3 sm:px-8">
        <span
          className="text-lg font-semibold leading-none tracking-[-0.025em] sm:text-xl"
          aria-label="BriefReady"
        >
          Brief<span className="text-accent">Ready.</span>
        </span>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <LanguageSelector language={language} onChange={onLanguageChange} />
          {onStartNew ? (
            <div className="relative">
              <Button
                className="size-9 min-h-9 min-w-9 px-0 sm:w-auto sm:px-4"
                variant="secondary"
                aria-label={copy.header.newBrief}
                onClick={onStartNew}
              >
                <RotateCcw aria-hidden="true" />
                <span className="hidden sm:inline">{copy.header.newBrief}</span>
              </Button>
              {startNewConfirmation}
            </div>
          ) : null}
          <ThemeToggle
            language={language}
            onToggle={onThemeToggle}
            theme={theme}
          />
        </div>
      </div>
    </header>
  );
}

type LanguageSelectorProps = {
  language: ContentLanguage;
  onChange: (language: ContentLanguage) => void;
};

function LanguageSelector({ language, onChange }: LanguageSelectorProps) {
  const copy = uiCopy[language];

  return (
    <fieldset
      className="language-selector flex h-9 items-center gap-0.5 rounded-lg border border-border p-1 sm:h-10"
      aria-label={copy.header.languageLabel}
    >
      <legend className="sr-only">{copy.header.languageLabel}</legend>
      {(['english', 'hinglish'] as const).map((option) => (
        <label
          key={option}
          className="language-selector__option flex h-7 cursor-pointer items-center rounded-md px-1.5 text-xs font-medium sm:h-8 sm:px-2.5"
          data-selected={language === option}
        >
          <input
            type="radio"
            className="sr-only"
            name="contentLanguage"
            value={option}
            aria-label={copy.header[option]}
            checked={language === option}
            onChange={() => onChange(option)}
          />
          {option === 'english' ? (
            'EN'
          ) : (
            <>
              <span className="sm:hidden">HI</span>
              <span className="hidden sm:inline">Hinglish</span>
            </>
          )}
        </label>
      ))}
    </fieldset>
  );
}

type ThemeToggleProps = {
  language: ContentLanguage;
  onToggle: () => void;
  theme: Theme;
};

function ThemeToggle({ language, onToggle, theme }: ThemeToggleProps) {
  const nextTheme = theme === 'dark' ? 'light' : 'dark';
  const label =
    nextTheme === 'dark'
      ? uiCopy[language].header.switchToDark
      : uiCopy[language].header.switchToLight;

  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={label}
      title={label}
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
