import type { Prefs } from '@/domain/types';

export const PALETTES = [
  { id: 'orange', name: 'Industrial Orange', accent: '#F59E0B' },
  { id: 'steel', name: 'Steel Blue', accent: '#60A5FA' },
  { id: 'forest', name: 'Forest Green', accent: '#34D399' },
  { id: 'violet', name: 'Graphite Violet', accent: '#A78BFA' },
] as const;
const CACHE = 'gip.theme';
type ThemePrefs = Pick<Prefs, 'theme' | 'palette' | 'large_text'>;

export function applyTheme(p: ThemePrefs): void {
  const dark =
    p.theme === 'dark' || (p.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  const el = document.documentElement;
  el.dataset.theme = dark ? 'dark' : 'light';
  el.dataset.palette = p.palette ?? 'orange';
  el.dataset.large = String(Boolean(p.large_text));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#101318' : '#F4F4F5');
  try {
    localStorage.setItem(
      CACHE,
      JSON.stringify({ theme: p.theme, palette: p.palette, large_text: p.large_text }),
    );
  } catch {
    // Csak a villanásmentes induláshoz kell.
  }
}
export function initTheme(): void {
  const read = (): ThemePrefs => {
    try {
      return JSON.parse(localStorage.getItem(CACHE) ?? '{}') as ThemePrefs;
    } catch {
      return {};
    }
  };
  applyTheme(read());
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(read()));
}
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
