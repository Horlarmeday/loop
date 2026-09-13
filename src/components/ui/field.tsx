import { useId } from 'react';
import type { ReactNode, TextareaHTMLAttributes } from 'react';

// ! Issue #2 carried D5 forward: every label paired with its control. The pairing
// ! is structural here — the id is generated and handed to both, so an unpaired
// ! label is not expressible. The delivered room export shipped `forgroep=`,
// ! which is exactly the defect this shape prevents.
export interface FieldProps {
  label: ReactNode;
  children: (props: { id: string }) => ReactNode;
  className?: string;
}

export function Field({ label, children, className }: FieldProps) {
  const id = useId();

  return (
    <div className={['grid gap-2', className].filter(Boolean).join(' ')}>
      <label
        htmlFor={id}
        className="text-text-secondary text-[13px] font-semibold"
      >
        {label}
      </label>
      {children({ id })}
    </div>
  );
}

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

export function Textarea({ className, ...props }: TextareaProps) {
  return (
    <textarea
      className={[
        'border-border-default bg-background-sunken text-text-primary rounded-panel caret-accent w-full resize-y border p-4 leading-relaxed',
        'placeholder:text-text-tertiary hover:border-border-strong',
        'focus-visible:outline-focus focus-visible:outline-2 focus-visible:outline-offset-2',
        'disabled:bg-background-raised disabled:text-text-disabled',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    />
  );
}
