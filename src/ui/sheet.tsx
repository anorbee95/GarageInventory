import { Dialog, VisuallyHidden } from 'radix-ui';
import { X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { cn } from '@/lib/util';
import { Button, Input } from './kit';

type Snap = 'peek' | 'half' | 'full';
const HEIGHT: Record<Snap, string> = { peek: '34dvh', half: '62dvh', full: '94dvh' };
const ORDER: Snap[] = ['peek', 'half', 'full'];

/** Alsó lap mobilon három magassággal, középre igazított ablak asztali nézetben. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  snap = 'full',
  footer,
  dirty,
  modal = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  snap?: Snap;
  footer?: ReactNode;
  dirty?: boolean;
  modal?: boolean;
}) {
  const [level, setLevel] = useState<Snap>(snap);
  const [drag, setDrag] = useState(0);
  const start = useRef<number | null>(null);
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    if (open) setLevel(snap);
  }
  const close = async () => {
    if (
      dirty &&
      !(await confirmDialog({
        title: 'Elveted a módosításokat?',
        text: 'A nem mentett adatok elvesznek.',
        confirm: 'Elvetés',
        danger: true,
      }))
    )
      return;
    onClose();
  };
  const step = (dir: 1 | -1) => {
    const next = ORDER[ORDER.indexOf(level) + dir];
    if (next) setLevel(next);
    else if (dir === -1) void close();
  };
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && void close()} modal={modal}>
      <Dialog.Portal>
        {modal && <Dialog.Overlay className="fixed inset-0 z-40 animate-[fade-in_200ms] bg-black/60" />}
        <Dialog.Content
          aria-describedby={undefined}
          tabIndex={-1}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus({ preventScroll: true });
          }}
          onInteractOutside={(e) => !modal && e.preventDefault()}
          style={
            {
              '--h': HEIGHT[level],
              transform: drag > 0 ? `translateY(${drag}px)` : undefined,
            } as React.CSSProperties
          }
          className={cn(
            'fixed inset-x-0 bottom-0 z-50 flex outline-none h-(--h) animate-[sheet-in_220ms_ease-out] flex-col rounded-t-3xl border border-line bg-surface shadow-2xl transition-[height] duration-200',
            modal
              ? 'md:inset-auto md:left-1/2 md:top-1/2 md:h-auto md:max-h-[88dvh] md:w-[34rem] md:-translate-x-1/2 md:-translate-y-1/2 md:animate-[fade-in_200ms] md:rounded-3xl'
              : 'md:left-auto md:right-4 md:bottom-4 md:h-auto md:max-h-[70dvh] md:w-96 md:rounded-3xl',
          )}
        >
          <div
            className="touch-none md:touch-auto"
            onPointerDown={(e) => {
              if (e.pointerType === 'touch') {
                start.current = e.clientY;
                e.currentTarget.setPointerCapture(e.pointerId);
              }
            }}
            onPointerMove={(e) => start.current !== null && setDrag(e.clientY - start.current)}
            onPointerUp={() => {
              if (start.current !== null && Math.abs(drag) > 60) step(drag < 0 ? 1 : -1);
              start.current = null;
              setDrag(0);
            }}
            onPointerCancel={() => {
              start.current = null;
              setDrag(0);
            }}
          >
            <div className="flex justify-center md:hidden">
              <button
                type="button"
                aria-label={level === 'full' ? 'Panel kisebbre' : 'Panel nagyobbra'}
                onClick={() =>
                  setLevel(level === 'full' ? 'half' : (ORDER[ORDER.indexOf(level) + 1] ?? 'full'))
                }
                className="flex h-6 w-24 items-center justify-center"
              >
                <span className="h-1.5 w-12 rounded-full bg-line" />
              </button>
            </div>
            <div className="flex items-center gap-2 px-4 pb-2 md:pt-3">
              <Dialog.Title className="min-w-0 flex-1 truncate text-lg font-bold">{title}</Dialog.Title>
              <Button size="icon" variant="ghost" aria-label="Bezárás" onClick={() => void close()}>
                <X aria-hidden />
              </Button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6">{children}</div>
          {footer && (
            <div className="border-t border-line p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {footer}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

interface ConfirmOptions {
  title: string;
  text?: ReactNode;
  confirm?: string;
  cancel?: string;
  danger?: boolean;
  /** Ha megadod, a gomb csak a pontos szöveg beírása után aktív. */
  typed?: string;
}
const useConfirm = create<{ o: ConfirmOptions | null; done: ((v: boolean) => void) | null }>(() => ({
  o: null,
  done: null,
}));
export const confirmDialog = (o: ConfirmOptions) =>
  new Promise<boolean>((done) => {
    useConfirm.getState().done?.(false);
    useConfirm.setState({ o, done });
  });
export function ConfirmHost() {
  const { o, done } = useConfirm();
  const [typed, setTyped] = useState('');
  useEffect(() => setTyped(''), [o]);
  const finish = (v: boolean) => {
    done?.(v);
    useConfirm.setState({ o: null, done: null });
  };
  return (
    <Dialog.Root open={Boolean(o)} onOpenChange={(x) => !x && finish(false)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/60" />
        <Dialog.Content
          role="alertdialog"
          className="fixed left-1/2 top-1/2 z-[61] w-[min(92vw,26rem)] -translate-x-1/2 -translate-y-1/2 space-y-4 rounded-3xl border border-line bg-surface p-6 shadow-2xl"
        >
          <Dialog.Title className="text-xl font-bold">{o?.title}</Dialog.Title>
          {o?.text ? (
            <Dialog.Description asChild>
              <div className="text-muted">{o.text}</div>
            </Dialog.Description>
          ) : (
            <VisuallyHidden.Root>
              <Dialog.Description>Megerősítés</Dialog.Description>
            </VisuallyHidden.Root>
          )}
          {o?.typed && (
            <Input
              aria-label={`Írd be: ${o.typed}`}
              placeholder={o.typed}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          )}
          <div className="flex gap-3">
            <Button block onClick={() => finish(false)}>
              {o?.cancel ?? 'Mégse'}
            </Button>
            <Button
              block
              variant={o?.danger ? 'danger' : 'primary'}
              disabled={Boolean(o?.typed) && typed.trim() !== o?.typed}
              onClick={() => finish(true)}
            >
              {o?.confirm ?? 'Rendben'}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
