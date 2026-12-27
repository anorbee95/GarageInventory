import { ApiError, type SyncApi } from './api';
import type { GarageDb } from './db';
import type { Repository } from './repository';

export type SyncPhase = 'offline' | 'syncing' | 'synced' | 'retry' | 'auth';
export interface SyncHooks {
  onPhase?: (p: SyncPhase, nextTryAt?: number) => void;
  /** A szerver szerint már nem tag: a hívó törli a helyi adatokat. */
  onRevoked?: () => void;
  onOnlineAuth?: () => void;
}
const SNAPSHOT_GAP = 2000;
export const backoffMs = (attempt: number, rnd = Math.random) =>
  Math.min(60_000, 1000 * 2 ** Math.min(attempt, 6)) * (0.5 + rnd() / 2);

/**
 * Szinkronmotor. Laponként példányosodik, de a Web Locks miatt egyszerre csak egy lap (a vezető) szinkronizál;
 * a többi BroadcastChannelen kéri. Ha a vezető lap bezárul, a zár automatikusan a következőé lesz.
 */
export class SyncEngine {
  private stopped = false;
  private leader = false;
  private running: Promise<void> | null = null;
  private again = false;
  private failures = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private channel: BroadcastChannel | null = null;
  private release: (() => void) | null = null;
  constructor(
    private readonly db: GarageDb,
    private readonly repo: Repository,
    private readonly api: SyncApi,
    private readonly hooks: SyncHooks = {},
    private readonly online: () => boolean = () => navigator.onLine,
    private readonly intervalMs = 30_000,
  ) {}

  start(): void {
    this.repo.onEnqueue = () => this.kick();
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(`sync-${this.db.name}`);
      this.channel.onmessage = (m: MessageEvent<string>) => {
        if (m.data === 'kick' && this.leader) void this.sync();
        if (m.data === 'revoked') this.hooks.onRevoked?.();
      };
    }
    const lead = () => {
      this.leader = true;
      void this.sync();
    };
    if (typeof navigator !== 'undefined' && navigator.locks) {
      void navigator.locks
        .request(`sync-${this.db.name}`, () => {
          if (this.stopped) return;
          lead();
          return new Promise<void>((r) => (this.release = r));
        })
        .catch(() => {});
    } else lead(); // zár nélkül is biztonságos: a szerver idempotens
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.kick);
      window.addEventListener('offline', this.goOffline);
      document.addEventListener('visibilitychange', this.onVisible);
    }
  }
  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    this.release?.();
    this.channel?.close();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.kick);
      window.removeEventListener('offline', this.goOffline);
      document.removeEventListener('visibilitychange', this.onVisible);
    }
  }
  private readonly goOffline = () => this.hooks.onPhase?.('offline');
  private readonly onVisible = () => {
    if (document.visibilityState === 'visible') this.kick();
  };
  /** Szinkron kérése (művelet, előtérbe kerülés, Realtime jelzés, kézi gomb). */
  readonly kick = (): void => {
    if (this.stopped) return;
    if (this.leader) void this.sync();
    else this.channel?.postMessage('kick');
  };

  sync(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.loop().finally(() => {
      this.running = null;
    });
    return this.running;
  }
  private async loop() {
    clearTimeout(this.timer);
    do {
      this.again = false;
      if (this.stopped) return;
      if (!this.online()) {
        this.hooks.onPhase?.('offline');
        return;
      }
      this.hooks.onPhase?.('syncing');
      try {
        await this.round();
        this.failures = 0;
        this.hooks.onOnlineAuth?.();
        this.hooks.onPhase?.('synced');
      } catch (e) {
        if (this.stopped) return;
        if (!(e instanceof ApiError)) throw e;
        await this.db.setMeta({ lastError: e.message });
        if (e.message === 'not_member') {
          this.channel?.postMessage('revoked');
          this.stop();
          this.hooks.onRevoked?.();
          return;
        }
        if (!e.network) {
          this.hooks.onPhase?.('auth');
          return;
        }
        const wait = backoffMs(this.failures++);
        this.hooks.onPhase?.('retry', Date.now() + wait);
        this.timer = setTimeout(() => void this.sync(), wait);
        return;
      }
    } while (this.again);
    this.timer = setTimeout(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') void this.sync();
    }, this.intervalMs);
  }

  private async round() {
    if ((await this.db.getMeta('cursor')) === undefined) await this.snapshot();
    for (;;) {
      const batch = await this.repo.takeBatch();
      if (!batch.length) break;
      const envelopes = batch.map((e) => ({
        id: e.id,
        type: e.op.type,
        payload: e.op.payload,
        base_seq: e.base_seq,
        depends_on: e.depends_on,
      }));
      let out;
      try {
        out = await this.api.push(this.db.garageId, envelopes);
      } catch (e) {
        // Nem tudjuk, megérkezett-e: ugyanazzal az azonosítóval próbáljuk újra.
        await this.repo.markRetry(batch.map((b) => b.id));
        throw e;
      }
      await this.repo.applyResults(out.results);
    }
    await this.pull();
  }
  private async snapshot() {
    await this.repo.applySnapshot(await this.api.snapshot(this.db.garageId));
  }
  private async pull() {
    for (;;) {
      const r = await this.api.pull(this.db.garageId, (await this.db.getMeta('cursor')) ?? 0, 500);
      if (r.reset) {
        await this.snapshot(); // az outbox megmarad, a snapshot után újrajátszódik
        return;
      }
      // Nagy lemaradásnál (pl. több ezer soros import) egy snapshot olcsóbb, mint sok lap.
      if (r.has_more && (r.head ?? 0) - r.seq > SNAPSHOT_GAP) return this.snapshot();
      await this.repo.applyChanges(r.changes ?? [], r.seq, r.role);
      if (!r.has_more) return;
    }
  }
}
