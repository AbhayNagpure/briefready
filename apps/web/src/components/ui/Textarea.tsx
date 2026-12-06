import type { ComponentPropsWithRef } from 'react';

type TextareaSize = 'compact' | 'default' | 'large';

export type TextareaProps = ComponentPropsWithRef<'textarea'> & {
  textareaSize?: TextareaSize;
};

const sizeClasses: Record<TextareaSize, string> = {
  compact: 'min-h-24',
  default: 'min-h-40',
  large: 'min-h-72',
};

export function Textarea({
  className = '',
  textareaSize = 'default',
  ...props
}: TextareaProps) {
  return (
    <textarea
      className={`${sizeClasses[textareaSize]} w-full resize-y rounded-md border border-border-strong bg-surface px-3 py-2.5 text-sm leading-6 text-foreground shadow-control transition-[background-color,border-color,box-shadow] duration-150 ease-out placeholder:text-text-muted hover:border-foreground/30 focus-visible:border-focus focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/20 disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-text-muted aria-invalid:border-negative aria-invalid:ring-negative/20 ${className}`}
      {...props}
    />
  );
}
