import type { ComponentPropsWithRef } from 'react';

type ButtonVariant = 'primary' | 'secondary';

export type ButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: ButtonVariant;
};

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'border-accent bg-accent text-white hover:border-accent-hover hover:bg-accent-hover active:border-accent-hover active:bg-accent-hover',
  secondary:
    'border-border-strong bg-surface text-foreground hover:border-foreground/30 hover:bg-surface-subtle active:bg-surface-subtle',
};

export function Button({
  children,
  className = '',
  type = 'button',
  variant = 'primary',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex h-10 items-center justify-center gap-2 rounded-md border px-4 text-sm font-medium shadow-control transition-[background-color,border-color,color,box-shadow] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:stroke-[1.5] ${variantClasses[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
