import { useLiveQuery } from 'dexie-react-hooks';
import {
  BarChart3,
  Box,
  CircleHelp,
  CloudOff,
  CloudUpload,
  Cog,
  Handshake,
  House,
  LayoutGrid,
  ListChecks,
  Menu,
  PanelLeft,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Smartphone,
  Tags,
  TriangleAlert,
  Check,
  type LucideIcon,
} from 'lucide-react';
import { Component, Suspense, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { Toaster } from 'sonner';
import { useCanEdit, useGarage } from '@/data/hooks';
import { useSession } from '@/data/session';
import { DialogHost } from '@/features/dialogs';
import { cn } from '@/lib/util';
import { Button, Loading } from '@/ui/kit';
import { ConfirmHost } from '@/ui/sheet';
import { Logo, LogoMark } from './logo';
import { openDialog, useUi } from './ui-state';
import { UpdateBanner } from './update';

export function Splash({ label }: { label: string }) {
  return (
    <div role="status" className="grid min-h-dvh place-items-center bg-bg">
      <div className="flex flex-col items-center gap-4">
        <LogoMark className="size-20" />
        <span className="text-xl font-bold">Garage Pro</span>
        <span className="text-sm text-muted">{label}</span>
      </div>
    </div>
  );
}
export class ErrorBoundary extends Component<
  { children: ReactNode; label?: string },
  { error: Error | null }
> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override componentDidCatch(e: Error, i: ErrorInfo) {
    console.error(e, i.componentStack);
  }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto max-w-md space-y-4 p-8 text-center">
        <TriangleAlert className="mx-auto size-10 text-warn" aria-hidden />
        <h1 className="text-xl font-bold">{this.props.label ?? 'Hiba történt ezen az oldalon'}</h1>
        <p className="text-muted">
          A helyben mentett adataid megvannak. Próbáld újra, vagy térj vissza a garázshoz.
        </p>
        <div className="flex justify-center gap-3">
          <Button onClick={() => this.setState({ error: null })}>Újra</Button>
          <Button variant="primary" onClick={() => location.assign('/')}>
            Garázs
          </Button>
        </div>
      </div>
    );
  }
}

export function SyncChip() {
  const { db } = useGarage();
  const phase = useSession((s) => s.phase);
  const navigate = useNavigate();
  const counts = useLiveQuery(async () => {
    const all = await db.outbox.toArray();
    return {
      pending: all.filter((e) => ['pending', 'sending', 'retry'].includes(e.status)).length,
      problem: all.filter((e) => ['conflict', 'rejected', 'blocked'].includes(e.status)).length,
    };
  }, [db]) ?? { pending: 0, problem: 0 };
  const [Icon, text, tone]: [LucideIcon, string, string] = counts.problem
    ? [TriangleAlert, `${counts.problem} ütközés`, 'text-danger']
    : phase === 'auth'
      ? [TriangleAlert, 'Jelentkezz be újra', 'text-warn']
      : phase === 'offline'
        ? [CloudOff, counts.pending ? `Helyben mentve: ${counts.pending}` : 'Offline', 'text-muted']
        : phase === 'syncing' && counts.pending
          ? [RefreshCw, 'Szinkronizálás', 'text-muted']
          : counts.pending || phase === 'retry'
            ? [CloudUpload, counts.pending ? `Függőben: ${counts.pending}` : 'Újrapróbálás', 'text-warn']
            : [Check, 'Szinkronizálva', 'text-ok'];
  return (
    <button
      type="button"
      onClick={() => navigate('/szinkron')}
      aria-label={`Szinkron állapota: ${text}`}
      className={cn(
        'flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl px-2.5 text-sm font-medium hover:bg-raised',
        tone,
      )}
    >
      <Icon className="size-4" aria-hidden />
      <span className={cn(phase === 'synced' && !counts.problem && !counts.pending && 'hidden sm:inline')}>
        {text}
      </span>
    </button>
  );
}
export function Avatar({ name, color, className }: { name: string; color: string; className?: string }) {
  const initials = name
    .split(/\s+/)
    .map((w) => w[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-9 place-items-center rounded-full text-sm font-bold text-[#101318]',
        className,
      )}
      style={{ background: color }}
    >
      {initials}
    </span>
  );
}

const MAIN = [
  { to: '/', label: 'Garázs', icon: House },
  { to: '/kereses', label: 'Keresés', icon: Search },
  { to: '/qr', label: 'QR', icon: QrCode },
  { to: '/tovabbi', label: 'Továbbiak', icon: Menu },
] as const;
const SIDE = [
  MAIN[0],
  MAIN[1],
  MAIN[2],
  { to: '/dobozok', label: 'Dobozok', icon: Box },
  { to: '/attekintes', label: 'Áttekintés', icon: BarChart3 },
  { to: '/leltar', label: 'Leltár', icon: ListChecks },
  { to: '/kiadott', label: 'Kölcsön és hiány', icon: Handshake },
  { to: '/cimkek', label: 'QR-címkék', icon: LayoutGrid },
  { to: '/besorolas', label: 'Kategóriák', icon: Tags },
  { to: '/garazs-mod', label: 'Garázs mód', icon: Smartphone },
  { to: '/beallitasok', label: 'Beállítások', icon: Cog },
  { to: '/sugo', label: 'Súgó', icon: CircleHelp },
] as const;

export function Shell() {
  const { garage, members, userId } = useGarage();
  const canEdit = useCanEdit();
  const { sidebar, garageMode } = useUi();
  const loc = useLocation();
  const [typing, setTyping] = useState(false);
  const me = members.find((m) => m.id === userId);
  useEffect(() => {
    // Mobil billentyűzet fölött ne lebegjen az alsó sáv.
    const f = (e: FocusEvent) =>
      setTyping(
        e.type === 'focusin' &&
          matchMedia('(pointer: coarse)').matches &&
          (e.target as HTMLElement).matches('input:not([type=checkbox]):not([type=file]), textarea'),
      );
    document.addEventListener('focusin', f);
    document.addEventListener('focusout', f);
    return () => {
      document.removeEventListener('focusin', f);
      document.removeEventListener('focusout', f);
    };
  }, []);
  useEffect(() => {
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [loc.pathname]);
  const bare = garageMode || loc.pathname === '/garazs-mod';
  return (
    <div className="flex h-dvh overflow-hidden">
      <a
        href="#main"
        className="sr-only z-[70] rounded-lg bg-accent p-3 text-on-accent focus:not-sr-only focus:fixed focus:left-2 focus:top-2"
      >
        Ugrás a tartalomhoz
      </a>
      {!bare && (
        <nav
          aria-label="Főmenü"
          className={cn(
            'hidden shrink-0 flex-col gap-1 overflow-y-auto border-r border-line bg-surface p-3 pt-[max(0.75rem,env(safe-area-inset-top))] md:flex',
            sidebar ? 'w-60' : 'w-[4.6rem]',
          )}
        >
          <div className="mb-3 flex items-center justify-between px-1">
            {sidebar && <Logo />}
            <Button
              size="icon"
              variant="ghost"
              aria-label={sidebar ? 'Oldalsáv összecsukása' : 'Oldalsáv kinyitása'}
              aria-expanded={sidebar}
              onClick={() => useUi.setState({ sidebar: !sidebar })}
            >
              <PanelLeft aria-hidden />
            </Button>
          </div>
          {canEdit && (
            <Button
              variant="primary"
              className={cn('mb-2', !sidebar && 'px-0')}
              aria-label="Hozzáadás"
              onClick={() => openDialog({ kind: 'plus' })}
            >
              <Plus aria-hidden />
              {sidebar && 'Hozzáadás'}
            </Button>
          )}
          {SIDE.map(({ to, label, icon: I }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              aria-label={label}
              title={sidebar ? undefined : label}
              className={({ isActive }) =>
                cn(
                  'flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium',
                  isActive ? 'bg-raised text-accent-ink' : 'text-fg hover:bg-raised',
                )
              }
            >
              <I className="size-5 shrink-0" aria-hidden />
              {sidebar && label}
            </NavLink>
          ))}
        </nav>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {!bare && (
          <header className="glass pt-safe z-20 border-b border-line">
            <div className="px-safe flex h-14 items-center gap-2">
              <span className="md:hidden">
                <Logo compact />
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold">{garage.name}</span>
              <SyncChip />
              <NavLink
                to="/profil"
                aria-label={`Profil: ${me?.display_name ?? ''}`}
                className="grid size-11 place-items-center rounded-full"
              >
                <Avatar name={me?.display_name ?? '?'} color={me?.monogram_color ?? '#8D98A8'} />
              </NavLink>
            </div>
          </header>
        )}
        <UpdateBanner />
        <main
          id="main"
          tabIndex={0}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain outline-none"
        >
          <ErrorBoundary key={loc.pathname}>
            <Suspense fallback={<Loading />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
        {!bare && !typing && (
          <nav aria-label="Alsó menü" className="glass z-20 border-t border-line pb-safe md:hidden">
            <div className="mx-auto grid h-16 max-w-lg grid-cols-5">
              {[MAIN[0], MAIN[1]].map((x) => (
                <Tab key={x.to} {...x} />
              ))}
              <button
                type="button"
                aria-label="Hozzáadás"
                disabled={!canEdit}
                onClick={() => openDialog({ kind: 'plus' })}
                className="grid place-items-center disabled:opacity-40"
              >
                <span className="grid size-12 place-items-center rounded-2xl bg-accent text-on-accent">
                  <Plus aria-hidden strokeWidth={2.6} />
                </span>
              </button>
              {[MAIN[2], MAIN[3]].map((x) => (
                <Tab key={x.to} {...x} />
              ))}
            </div>
          </nav>
        )}
      </div>
      <DialogHost />
      <ConfirmHost />
      <AppToaster />
    </div>
  );
}
function Tab({ to, label, icon: I }: { to: string; label: string; icon: LucideIcon }) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      className={({ isActive }) =>
        cn(
          'flex flex-col items-center justify-center gap-0.5 text-[0.7rem] font-semibold',
          isActive ? 'text-accent-ink' : 'text-muted',
        )
      }
    >
      <I className="size-6" aria-hidden />
      {label}
    </NavLink>
  );
}
export const AppToaster = () => (
  <Toaster
    position="top-center"
    theme={document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'}
    offset={{ top: 'calc(env(safe-area-inset-top) + 4rem)' }}
    mobileOffset={{ top: 'calc(env(safe-area-inset-top) + 4rem)' }}
    toastOptions={{
      actionButtonStyle: { minHeight: 36, background: 'var(--accent)', color: 'var(--on-accent)' },
    }}
    containerAriaLabel="Értesítések"
  />
);

/** Egységes oldalkeret. */
export function Page({
  title,
  actions,
  children,
  wide,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    document.title = `${title} – Garage Pro`;
  }, [title]);
  return (
    <div className={cn('px-safe mx-auto w-full space-y-4 py-4 pb-10', wide ? 'max-w-6xl' : 'max-w-3xl')}>
      <div className="flex min-h-11 flex-wrap items-center gap-2">
        <h1 className="min-w-0 flex-1 text-2xl font-bold tracking-tight">{title}</h1>
        {actions}
      </div>
      {children}
    </div>
  );
}
