import type { SupabaseClient } from '@supabase/supabase-js';
import type { EntityMap, EntityName, Role } from '@/domain/types';

export interface OpEnvelope {
  id: string;
  type: string;
  payload: unknown;
  base_seq: number;
  depends_on: string[];
}
export interface OpResult {
  id: string;
  status: 'applied' | 'conflict' | 'rejected' | 'blocked';
  code?: string;
  detail?: Record<string, unknown>;
  seq?: number;
}
export interface Change {
  entity: EntityName;
  id: string;
  seq: number;
  deleted: boolean;
  doc: EntityMap[EntityName] | null;
}
export interface Snapshot {
  seq: number;
  role: Role;
  entities: Partial<{ [E in EntityName]: EntityMap[E][] }>;
}
export interface Pull {
  reset: boolean;
  seq: number;
  role: Role;
  changes?: Change[];
  has_more?: boolean;
  /** A garázs aktuális sorszáma; ebből látszik, mekkora a lemaradás. */
  head?: number;
}
export interface SyncApi {
  push(garage: string, ops: OpEnvelope[]): Promise<{ results: OpResult[]; seq: number }>;
  pull(garage: string, since: number, limit: number): Promise<Pull>;
  snapshot(garage: string): Promise<Snapshot>;
}
export interface MyContext {
  user_id: string;
  profile: { display_name: string; monogram_color: string } | null;
  garages: { id: string; name: string; role: Role }[];
  can_create_garage: boolean;
}
export class ApiError extends Error {
  constructor(
    message: string,
    readonly network: boolean,
  ) {
    super(message);
  }
}

/** A szerver által adott üzenet stabil hibakód; minden más (időtúllépés, 5xx) hálózati, újrapróbálható hiba. */
export async function rpc<T>(sb: SupabaseClient, fn: string, args: object = {}): Promise<T> {
  let r;
  try {
    r = await sb.rpc(fn, args).abortSignal(AbortSignal.timeout(20_000));
  } catch {
    throw new ApiError('network', true);
  }
  if (r.error) {
    if (r.error.code?.startsWith('GI')) throw new ApiError(r.error.message, false);
    if (r.status === 401 || r.error.code === 'PGRST301') throw new ApiError('not_authenticated', false);
    if (r.status === 403) throw new ApiError('forbidden', false);
    throw new ApiError('network', true);
  }
  return r.data as T;
}
export function createSyncApi(sb: SupabaseClient): SyncApi {
  return {
    push: (p_garage, p_ops) => rpc(sb, 'apply_operations', { p_garage, p_ops }),
    pull: (p_garage, p_since, p_limit) => rpc(sb, 'pull_changes', { p_garage, p_since, p_limit }),
    snapshot: (p_garage) => rpc(sb, 'get_snapshot', { p_garage }),
  };
}
