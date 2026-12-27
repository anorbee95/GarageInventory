import { cva, type VariantProps } from 'class-variance-authority';
import { Slot, Switch as RSwitch } from 'radix-ui';
import { ChevronRight, Loader2, Minus, Plus } from 'lucide-react';
import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/util';

export const buttonVariants = cva(
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl px-4 text-[0.95rem] font-semibold transition-colors duration-150 disabled:opacity-50 disabled:pointer-events-none select-none [&>svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-accent text-on-accent hover:brightness-110',
        secondary: 'bg-raised text-fg hover:brightness-110',
        outline: 'border border-line bg-transparent text-fg hover:bg-raised',
        ghost: 'bg-transparent text-fg hover:bg-raised',
        danger: 'bg-danger text-bg hover:brightness-110',
      },
      size: { md: '', icon: 'px-0', lg: 'min-h-14 text-lg px-6', xl: 'min-h-20 text-xl px-6 rounded-2xl' },
      block: { true: 'w-full' },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
);
type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean; busy?: boolean };
export function Button({
  className,
  variant,
  size,
  block,
  asChild,
  busy,
  children,
  disabled,
  ...p
}: ButtonProps) {
  const cls = cn(buttonVariants({ variant, size, block }), className);
  if (asChild)
    return (
      <Slot.Root className={cls} {...p}>
        {children}
      </Slot.Root>
    );
  return (
    <button type="button" className={cls} disabled={disabled || busy} aria-busy={busy || undefined} {...p}>
      {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
const field =
  'w-full min-h-11 rounded-xl border border-line bg-bg px-3 text-fg placeholder:text-muted aria-[invalid=true]:border-danger';
export const Input = ({ className, ...p }: ComponentProps<'input'>) => (
  <input className={cn(field, className)} {...p} />
);
export const Textarea = ({ className, ...p }: ComponentProps<'textarea'>) => (
  <textarea rows={3} className={cn(field, 'py-2.5', className)} {...p} />
);
export const Select = ({ className, ...p }: ComponentProps<'select'>) => (
  <select className={cn(field, 'pr-8', className)} {...p} />
);

/** Címke + mező + hiba összekötve; a gyermek függvény megkapja az akadálymentességi attribútumokat. */
export function Field({
  label,
  error,
  hint,
  children,
  className,
}: {
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
  className?: string;
  children: (a: { id: string; 'aria-invalid': boolean; 'aria-describedby': string | undefined }) => ReactNode;
}) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="block text-sm font-medium text-muted">
        {label}
      </label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': note ? `${id}-n` : undefined })}
      {note && (
        <p
          id={`${id}-n`}
          role={error ? 'alert' : undefined}
          className={cn('text-sm', error ? 'text-danger' : 'text-muted')}
        >
          {note}
        </p>
      )}
    </div>
  );
}
export function Toggle({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 py-1.5">
      <label htmlFor={id} className="min-w-0 flex-1">
        <span className="block">{label}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </label>
      <RSwitch.Root
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
        className="relative h-8 w-14 shrink-0 rounded-full bg-line transition-colors data-[state=checked]:bg-accent disabled:opacity-50 before:absolute before:-inset-y-1.5 before:inset-x-0"
      >
        <RSwitch.Thumb className="block size-6 translate-x-1 rounded-full bg-fg transition-transform data-[state=checked]:translate-x-7 data-[state=checked]:bg-on-accent" />
      </RSwitch.Root>
    </div>
  );
}
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn('flex gap-1 rounded-xl bg-raised p-1', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'min-h-11 min-w-11 flex-auto whitespace-nowrap rounded-lg px-3 text-sm font-semibold transition-colors',
            o.value === value ? 'bg-accent text-on-accent' : 'text-fg',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
export const Card = ({ className, ...p }: ComponentProps<'section'>) => (
  <section className={cn('rounded-2xl border border-line bg-surface p-4', className)} {...p} />
);
export const Badge = ({
  className,
  tone = 'muted',
  ...p
}: ComponentProps<'span'> & { tone?: 'muted' | 'accent' | 'danger' | 'ok' | 'warn' }) => (
  <span
    className={cn(
      'inline-flex items-center gap-1 rounded-md bg-raised px-2 py-0.5 text-xs font-semibold',
      {
        'text-muted': tone === 'muted',
        'text-accent-ink': tone === 'accent',
        'text-danger': tone === 'danger',
        'text-ok': tone === 'ok',
        'text-warn': tone === 'warn',
      },
      className,
    )}
    {...p}
  />
);
export const Skeleton = ({ className }: { className?: string }) => (
  <div aria-hidden className={cn('animate-pulse rounded-xl bg-raised', className)} />
);
export function Loading({ label = 'Betöltés' }: { label?: string }) {
  return (
    <div role="status" className="space-y-3 p-4">
      <span className="sr-only">{label}</span>
      <Skeleton className="h-12" />
      <Skeleton className="h-24" />
      <Skeleton className="h-24" />
    </div>
  );
}
export function Empty({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      {icon && <div className="text-muted [&>svg]:size-10">{icon}</div>}
      <p className="text-lg font-semibold">{title}</p>
      {children && <div className="max-w-sm space-y-4 text-muted">{children}</div>}
    </div>
  );
}
export function QuantityInput({
  value,
  onChange,
  min = 0,
  max = 1_000_000,
  id,
  label,
  ...a
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  id?: string;
  label: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string | undefined;
}) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  return (
    <div className="flex items-center gap-2">
      <Button
        size="icon"
        aria-label={`${label}: eggyel kevesebb`}
        disabled={value <= min}
        onClick={() => onChange(clamp(value - 1))}
      >
        <Minus aria-hidden />
      </Button>
      <Input
        {...a}
        id={id}
        aria-label={id ? undefined : label}
        inputMode="numeric"
        pattern="[0-9]*"
        className="text-center font-semibold tabular-nums"
        value={String(value)}
        onFocus={(e) => e.target.select()}
        onChange={(e) => onChange(clamp(Number(e.target.value.replace(/\D/g, '').slice(0, 7) || 0)))}
      />
      <Button
        size="icon"
        aria-label={`${label}: eggyel több`}
        disabled={value >= max}
        onClick={() => onChange(clamp(value + 1))}
      >
        <Plus aria-hidden />
      </Button>
    </div>
  );
}
export function Row({
  icon,
  title,
  sub,
  right,
  onClick,
  className,
}: {
  icon?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  const body = (
    <>
      {icon}
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate font-medium">{title}</span>
        {sub && <span className="block truncate text-sm text-muted">{sub}</span>}
      </span>
      {right ?? (onClick && <ChevronRight aria-hidden className="size-5 shrink-0 text-muted" />)}
    </>
  );
  const cls = cn('flex min-h-14 w-full items-center gap-3 rounded-xl px-3 py-2', className);
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(cls, 'transition-colors hover:bg-raised')}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}
