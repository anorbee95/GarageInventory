import { cn } from '@/lib/util';

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('size-9', className)} aria-hidden>
      <rect width="64" height="64" rx="15" fill="#1C222B" />
      <path d="M12 29 32 14l20 15v21a2 2 0 0 1-2 2h-3V33H17v19h-3a2 2 0 0 1-2-2z" fill="#F59E0B" />
      <path d="M21 38h22v3.6H21zM21 45h22v3.6H21z" fill="#F4F4F5" />
    </svg>
  );
}
export function Logo({ compact }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark />
      {!compact && (
        <span className="text-lg font-bold tracking-tight">
          Garage <span className="text-accent-ink">Pro</span>
        </span>
      )}
    </span>
  );
}
