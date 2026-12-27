import { useMemo, type ReactNode } from 'react';
import { doorRect, footprint, toDraft } from '@/domain/geometry';
import type { LayoutDraft, LayoutDraftObject } from '@/domain/operations';
import { useGarage } from '@/data/hooks';
import { cn } from '@/lib/util';

export function useLayoutDraft(): LayoutDraft {
  const { garage, layout, inv } = useGarage();
  return useMemo(() => toDraft(garage, layout, inv.data.locations), [garage, layout, inv.data.locations]);
}
interface PlanProps {
  draft: LayoutDraft;
  selectedId?: string | null;
  highlights?: Map<string, number>;
  onSelect?: (o: LayoutDraftObject) => void;
  badge?: (o: LayoutDraftObject) => string;
  path?: { x: number; y: number }[] | null;
  invalid?: Set<string>;
  grid?: boolean;
  children?: ReactNode;
  className?: string;
  svgRef?: React.Ref<SVGSVGElement>;
  onObjectPointerDown?: (o: LayoutDraftObject, e: React.PointerEvent<SVGGElement>) => void;
}
/** Méretarányos alaprajz SVG-ben; a 3D nézettel azonos mm koordinátákat használ. */
export function Plan({
  draft,
  selectedId,
  highlights,
  onSelect,
  badge,
  path,
  invalid,
  grid,
  children,
  className,
  svgRef,
  onObjectPointerDown,
}: PlanProps) {
  const { width_mm: w, length_mm: l } = draft.room;
  const m = 160;
  const doors = draft.objects.filter((o) => o.kind === 'door');
  const solid = draft.objects.filter((o) => o.kind !== 'door');
  return (
    <svg
      ref={svgRef}
      viewBox={`${-m} ${-m} ${w + 2 * m} ${l + 2 * m}`}
      role="group"
      aria-label={`Alaprajz: ${w / 1000} × ${l / 1000} méter`}
      className={cn('h-full w-full select-none', className)}
    >
      <defs>
        <pattern id="grid50" width="250" height="250" patternUnits="userSpaceOnUse">
          <path d="M250 0H0V250" fill="none" stroke="var(--line)" strokeWidth="6" />
        </pattern>
      </defs>
      <rect x={-50} y={-50} width={w + 100} height={l + 100} rx={40} fill="var(--line)" />
      <rect width={w} height={l} fill="var(--surface)" />
      {grid && <rect width={w} height={l} fill="url(#grid50)" />}
      {doors.map((o) => {
        const r = doorRect(o, draft.room, 100);
        const out = o.wall === 'left' || o.wall === 'top' ? -60 : 10;
        const vertical = o.wall === 'left' || o.wall === 'right';
        return (
          <g
            key={o.id}
            data-id={o.id}
            onPointerDown={(e) => onObjectPointerDown?.(o, e)}
            {...(onSelect
              ? {
                  role: 'button',
                  tabIndex: 0,
                  'aria-label': `Ajtó: ${o.name}`,
                  onClick: () => onSelect(o),
                  onKeyDown: (e: React.KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && onSelect(o),
                }
              : {})}
            className={onSelect ? 'cursor-pointer' : undefined}
          >
            <rect
              x={r.x + (vertical ? out : 0)}
              y={r.y + (vertical ? 0 : out)}
              width={r.w}
              height={r.d}
              rx={20}
              fill={invalid?.has(o.id) ? 'var(--danger)' : 'var(--fg)'}
              stroke={selectedId === o.id ? 'var(--accent)' : 'none'}
              strokeWidth={30}
            />
            <text
              x={r.x + r.w / 2 + (o.wall === 'left' ? 190 : o.wall === 'right' ? -190 : 0)}
              y={r.y + r.d / 2 + (o.wall === 'top' ? 190 : o.wall === 'bottom' ? -110 : 40)}
              textAnchor="middle"
              fontSize={100}
              fill="var(--muted)"
            >
              Ajtó
            </text>
          </g>
        );
      })}
      {solid.map((o) => {
        const r = footprint(o);
        const n = highlights?.get(o.id);
        const sel = selectedId === o.id;
        const dim = highlights && highlights.size > 0 && !n;
        const text = badge?.(o);
        return (
          <g
            key={o.id}
            data-id={o.id}
            opacity={dim ? 0.4 : 1}
            onPointerDown={(e) => onObjectPointerDown?.(o, e)}
            {...(onSelect
              ? {
                  role: 'button',
                  tabIndex: 0,
                  'aria-pressed': sel,
                  'aria-label': `${o.code} ${o.name}${text ? `, ${text}` : ''}${n ? `, ${n} találat` : ''}`,
                  onClick: () => onSelect(o),
                  onKeyDown: (e: React.KeyboardEvent) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelect(o);
                    }
                  },
                }
              : {})}
            className={cn('outline-none focus-visible:[&>rect]:stroke-fg', onSelect && 'cursor-pointer')}
          >
            <rect
              x={r.x + 12}
              y={r.y + 12}
              width={r.w - 24}
              height={r.d - 24}
              rx={36}
              strokeWidth={24}
              fill={sel || n ? 'var(--accent)' : 'var(--raised)'}
              stroke={
                invalid?.has(o.id)
                  ? 'var(--danger)'
                  : sel
                    ? 'var(--fg)'
                    : n
                      ? 'var(--accent)'
                      : 'var(--muted)'
              }
              strokeDasharray={o.kind === 'floor' ? '60 40' : undefined}
            />
            <text
              x={r.x + r.w / 2}
              y={r.y + r.d / 2 + (text ? 5 : 45)}
              textAnchor="middle"
              fontSize={130}
              fontWeight={700}
              fill={sel || n ? 'var(--on-accent)' : 'var(--fg)'}
            >
              {o.code}
            </text>
            {text && (
              <text
                x={r.x + r.w / 2}
                y={r.y + r.d / 2 + 120}
                textAnchor="middle"
                fontSize={82}
                fill={sel || n ? 'var(--on-accent)' : 'var(--muted)'}
              >
                {text}
              </text>
            )}
          </g>
        );
      })}
      {path && (
        <polyline
          points={path.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke="var(--accent-ink)"
          strokeWidth={36}
          strokeDasharray="70 50"
          strokeLinecap="round"
          strokeLinejoin="round"
          pointerEvents="none"
        />
      )}
      {children}
    </svg>
  );
}
