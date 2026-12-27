import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...c: ClassValue[]) => twMerge(clsx(c));
export const newId = () => crypto.randomUUID();
const dt = new Intl.DateTimeFormat('hu-HU', { dateStyle: 'medium', timeStyle: 'short' });
const d = new Intl.DateTimeFormat('hu-HU', { dateStyle: 'medium' });
const n = new Intl.NumberFormat('hu-HU');
export const fmtDateTime = (v: string | number) => dt.format(new Date(v));
export const fmtDate = (v: string) => d.format(new Date(`${v.slice(0, 10)}T12:00:00`));
export const fmtNum = (v: number) => n.format(v);
/** Helyi naptári nap ISO alakban. */
export function today(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
export function download(data: Blob | string, name: string, type = 'text/plain;charset=utf-8'): void {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type }) : data);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
/** Csak készülékhez kötött beállítás (grafika, kamera, listasűrűség). */
export function deviceSetting<T>(key: string, fallback: T): { get(): T; set(v: T): void } {
  const k = `gip.device.${key}`;
  return {
    get() {
      try {
        const v = localStorage.getItem(k);
        return v === null ? fallback : (JSON.parse(v) as T);
      } catch {
        return fallback;
      }
    },
    set(v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch {
        // A készülékbeállítás elvesztése nem akadályozhat műveletet.
      }
    },
  };
}
