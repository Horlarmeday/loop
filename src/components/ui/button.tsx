import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

const BASE =
  'inline-flex items-center justify-center gap-2 rounded border border-transparent text-[13px] font-semibold whitespace-nowrap transition-colors duration-100 ease-instrument disabled:cursor-not-allowed disabled:border-border-subtle disabled:bg-background-sunken disabled:text-text-disabled active:not-disabled:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

// ! The room is the whole viewport and its controls are 44px touch targets,
// ! where the foundation's proof-sheet buttons sit at 32px. The larger target
// ! is the shipped one; `compact` keeps the foundation's density available.
const SIZES = {
  default: 'min-h-11 px-3 py-2',
  compact: 'min-h-8 px-2.5 py-1.5 text-xs',
} as const;

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-background-sunken hover:not-disabled:bg-accent-hover active:not-disabled:bg-accent-active',
  secondary:
    'border-border-default bg-background-raised text-text-primary hover:not-disabled:bg-background-overlay',
  ghost:
    'bg-transparent text-text-secondary hover:not-disabled:bg-background-overlay hover:not-disabled:text-text-primary',
  danger:
    'border-danger bg-transparent text-danger hover:not-disabled:bg-danger-subtle',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: keyof typeof SIZES;
  children?: ReactNode;
}

export function Button({
  variant = 'ghost',
  size = 'default',
  type = 'button',
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={[BASE, SIZES[size], VARIANTS[variant], className]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {children}
    </button>
  );
}

export function Shortcut({ children }: { children: ReactNode }) {
  return (
    <kbd
      aria-hidden="true"
      className="border-border-strong bg-background-sunken text-text-secondary rounded-[3px] border border-b-2 px-[5px] py-1 font-mono text-[10px] leading-none font-semibold"
    >
      {children}
    </kbd>
  );
}
