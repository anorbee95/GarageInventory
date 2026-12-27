import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { create } from 'zustand';
import { DomainError } from '@/domain/errors';
import type { LayoutDraft } from '@/domain/operations';
import type { Role } from '@/domain/types';
import { ApiError, createSyncApi, rpc, type MyContext } from './api';
import { GarageDb } from './db';
import { purge, Repository } from './repository';
import { SyncEngine, type SyncPhase } from './sync';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  if (!url || !key) throw new Error('config');
  client ??= createClient(url, key, {
    auth: { storageKey: 'gip.auth', detectSessionInUrl: false, flowType: 'pkce' },
  });
  return client;
}

/** Offline induláshoz szükséges helyi azonosság. Nem jogosultsági bizonyíték: azt mindig a szerver ellenőrzi. */
export interface Identity {
  userId: string;
  email: string;
  garageId: string;
  garageName: string;
  role: Role;
  lastOnlineAt: number;
  maxSeenAt: number;
}
const KEY = 'gip.identity';
const INVITE_KEY = 'gip.invite';
export const OFFLINE_DAYS = 30;
const DAY = 86_400_000;
export function offlineAllowed(i: Pick<Identity, 'lastOnlineAt' | 'maxSeenAt'>, now = Date.now()): boolean {
  return now - i.lastOnlineAt <= OFFLINE_DAYS * DAY && now >= i.maxSeenAt - DAY; // visszaállított óra sem hosszabbít
}
function readIdentity(): Identity | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Identity | null;
  } catch {
    return null;
  }
}
const writeIdentity = (i: Identity | null) =>
  i ? localStorage.setItem(KEY, JSON.stringify(i)) : localStorage.removeItem(KEY);

export type Stage =
  'boot' | 'config' | 'login' | 'profile' | 'onboarding' | 'no_garage' | 'locked' | 'ready' | 'unreachable';
interface SessionState {
  stage: Stage;
  notice: string | null;
  identity: Identity | null;
  db: GarageDb | null;
  repo: Repository | null;
  phase: SyncPhase;
  nextTryAt: number | null;
}
export const useSession = create<SessionState>(() => ({
  stage: 'boot',
  notice: null,
  identity: null,
  db: null,
  repo: null,
  phase: 'offline',
  nextTryAt: null,
}));
const set = useSession.setState;
let engine: SyncEngine | null = null;
let channel: RealtimeChannel | null = null;

function closeGarage() {
  engine?.stop();
  engine = null;
  if (channel) void supabase().removeChannel(channel);
  channel = null;
}
function openGarage(identity: Identity) {
  closeGarage();
  const db = new GarageDb(identity.userId, identity.garageId);
  const repo = new Repository(db);
  const touch = () => {
    const now = Date.now();
    const next = { ...(useSession.getState().identity ?? identity), lastOnlineAt: now, maxSeenAt: now };
    writeIdentity(next);
    set({ identity: next });
  };
  engine = new SyncEngine(db, repo, createSyncApi(supabase()), {
    onPhase: (phase, nextTryAt) => set({ phase, nextTryAt: nextTryAt ?? null }),
    onOnlineAuth: touch,
    onRevoked: () => void wipe('Megszűnt a hozzáférésed ehhez a garázshoz, ezért a helyi adatokat töröltük.'),
  });
  writeIdentity({ ...identity, maxSeenAt: Math.max(identity.maxSeenAt, Date.now()) });
  set({ stage: 'ready', identity, db, repo, phase: navigator.onLine ? 'syncing' : 'offline' });
  engine.start();
  // A Realtime csak jelzés; az adat mindig a jogosultságellenőrzött pull úton érkezik.
  channel = supabase()
    .channel(`garage-${identity.garageId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'garage_sync_state',
        filter: `garage_id=eq.${identity.garageId}`,
      },
      () => engine?.kick(),
    )
    .subscribe();
  if (navigator.storage?.persist) void navigator.storage.persist().catch(() => false);
}
async function wipe(notice: string | null) {
  const { db } = useSession.getState();
  closeGarage();
  writeIdentity(null);
  set({ stage: 'boot', identity: null, db: null, repo: null, notice });
  if (db) await purge(db).catch(() => {});
  await resolveStage();
}

export async function boot(): Promise<void> {
  if (!url || !key) return set({ stage: 'config' });
  const i = readIdentity();
  if (i) {
    if (offlineAllowed(i)) {
      openGarage(i);
      return;
    }
    set({ stage: 'locked', identity: i });
    if (navigator.onLine) await resolveStage().catch(() => {});
    return;
  }
  await resolveStage();
}
/** Online állapot alapján eldönti, melyik képernyő következik. */
export async function resolveStage(): Promise<void> {
  const sb = supabase();
  const { data, error } = await sb.auth.getSession();
  if (!data.session) return set({ stage: error && !navigator.onLine ? 'unreachable' : 'login' });
  let ctx: MyContext;
  try {
    ctx = await rpc<MyContext>(sb, 'get_my_context');
  } catch (e) {
    if (e instanceof ApiError && !e.network) {
      await sb.auth.signOut({ scope: 'local' });
      return set({ stage: 'login' });
    }
    return set({ stage: useSession.getState().stage === 'locked' ? 'locked' : 'unreachable' });
  }
  if (!ctx.profile) return set({ stage: 'profile' });
  const token = sessionStorage.getItem(INVITE_KEY);
  if (token && !ctx.garages.length) {
    const r = await rpc<{ ok: boolean; code?: string }>(sb, 'accept_invitation', { p_token: token });
    sessionStorage.removeItem(INVITE_KEY);
    if (r.ok) return resolveStage();
    set({ notice: 'A meghívó érvénytelen, lejárt, vagy más e-mail-címre szól.' });
  }
  const g = ctx.garages[0];
  if (!g) return set({ stage: ctx.can_create_garage ? 'onboarding' : 'no_garage' });
  const now = Date.now();
  openGarage({
    userId: ctx.user_id,
    email: data.session.user.email ?? '',
    garageId: g.id,
    garageName: g.name,
    role: g.role,
    lastOnlineAt: now,
    maxSeenAt: now,
  });
}

const authError = (e: { code?: string; status?: number; name?: string }): Error => {
  if (e.name === 'AuthRetryableFetchError') return new ApiError('network', true);
  if (e.status === 429) return new Error('rate_limited');
  return new Error(e.code ?? 'unknown');
};
export async function requestOtp(email: string): Promise<void> {
  const { error } = await supabase().auth.signInWithOtp({
    email: email.trim().toLowerCase(),
    options: { shouldCreateUser: false },
  });
  // Nem áruljuk el, hogy egy cím regisztrált-e.
  if (error && !['otp_disabled', 'user_not_found', 'signup_disabled'].includes(error.code ?? ''))
    throw authError(error);
}
export async function verifyOtp(
  email: string,
  token: string,
  type: 'email' | 'email_change' = 'email',
): Promise<void> {
  const { error } = await supabase().auth.verifyOtp({ email: email.trim().toLowerCase(), token, type });
  if (error) throw authError(error);
}
export async function finishLogin(): Promise<void> {
  set({ notice: null });
  await resolveStage();
}
export async function saveProfile(name: string, color: string): Promise<void> {
  await rpc(supabase(), 'save_profile', { p_name: name, p_color: color });
  if (engine) engine.kick();
  else await resolveStage();
}
export async function createGarage(id: string, layout: LayoutDraft): Promise<void> {
  await rpc(supabase(), 'create_garage', { p_id: id, p_layout: layout });
  await resolveStage();
}
export async function changeEmail(email: string): Promise<void> {
  const { error } = await supabase().auth.updateUser({ email: email.trim().toLowerCase() });
  if (error) throw authError(error);
}
export function emailChanged(email: string): void {
  const i = useSession.getState().identity;
  if (!i) return;
  const next = { ...i, email };
  writeIdentity(next);
  set({ identity: next });
}
export async function logout(scope: 'local' | 'global' = 'local'): Promise<void> {
  if (scope === 'global') {
    const { error } = await supabase().auth.signOut({ scope });
    if (error) throw authError(error);
  } else await supabase().auth.signOut({ scope });
  await wipe(null);
}
/** Tag-, tulajdon- és fiókműveletek: csak online, közvetlenül a szerveren. */
export async function online<T>(fn: string, args: object = {}): Promise<T> {
  if (!navigator.onLine) throw new DomainError('offline_only');
  const r = await rpc<T>(supabase(), fn, args);
  engine?.kick();
  return r;
}
export async function sendInvite(garage_id: string, email: string, role: Role): Promise<void> {
  const { error } = await supabase().functions.invoke('invite-member', { body: { garage_id, email, role } });
  if (!error) return;
  let code = 'network';
  try {
    code = ((await (error.context as Response).json()) as { code: string }).code;
  } catch {
    // Nem JSON válasz: hálózati hiba.
  }
  throw new Error(code);
}
export const rememberInvite = (token: string) => sessionStorage.setItem(INVITE_KEY, token);
export const syncNow = () => engine?.kick();
export const afterGarageGone = () => wipe(null);
