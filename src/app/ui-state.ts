import { create } from 'zustand';
import type { Item } from '@/domain/types';

/** Csak felületi állapot; adat soha nem kerül ide. */
export type Dialog =
  | { kind: 'item'; edit?: Item; copy?: Item; locationId?: string; quantity?: number; stocktakeId?: string }
  | { kind: 'container'; editId?: string; copyId?: string; parentId?: string }
  | { kind: 'stock'; itemId?: string; locationId?: string; mode?: 'adjust' | 'correct' }
  | { kind: 'move'; itemId?: string; from?: string; to?: string }
  | { kind: 'moveContainer'; id: string }
  | { kind: 'allocate'; itemId: string; allocation?: 'loan' | 'in_use' | 'missing' }
  | { kind: 'return'; allocationId: string }
  | { kind: 'plus' };
interface UiState {
  dialog: Dialog | null;
  formOpen: boolean;
  sidebar: boolean;
  garageMode: boolean;
  currentLocation: string | null;
}
export const useUi = create<UiState>(() => ({
  dialog: null,
  formOpen: false,
  sidebar: true,
  garageMode: false,
  currentLocation: null,
}));
export const openDialog = (dialog: Dialog) => useUi.setState({ dialog });
export const closeDialog = () => useUi.setState({ dialog: null });

/** Nem mentett űrlapok számlálója: a frissítés és a navigáció ezt kérdezi le. */
const dirty = new Set<symbol>();
export function trackDirty(): { set(v: boolean): void; release(): void } {
  const k = Symbol('dirty');
  return { set: (v) => void (v ? dirty.add(k) : dirty.delete(k)), release: () => void dirty.delete(k) };
}
export const hasDirtyForm = () => dirty.size > 0;
