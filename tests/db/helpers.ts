import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { defaultTemplate } from '@/domain/templates';
import type { Operation } from '@/domain/operations';
import { conn, resetDatabase, startCluster } from '../../tools/pg-local.mjs';

export const uid = () => randomUUID();
export interface User {
  id: string;
  sid: string;
  email: string;
}
export interface OpResult {
  id: string;
  status: 'applied' | 'conflict' | 'rejected' | 'blocked';
  code?: string;
  detail?: Record<string, unknown>;
  duplicate?: boolean;
  seq?: number;
}
export type Envelope = {
  id: string;
  type: string;
  payload: unknown;
  base_seq: number;
  depends_on?: string[];
};

export async function open(database = 'gip_test') {
  startCluster();
  const admin = await resetDatabase(database);
  return new TestDb(admin, database);
}
export class TestDb {
  constructor(
    readonly admin: pg.Client,
    readonly database: string,
  ) {}
  async client() {
    const c = new pg.Client(conn(this.database));
    await c.connect();
    return c;
  }
  async user(email: string, profile: string | null = email.split('@')[0]!): Promise<User> {
    const id = uid();
    const sid = uid();
    await this.admin.query('insert into auth.users (id, email) values ($1, $2)', [id, email]);
    await this.admin.query('insert into auth.sessions (id, user_id) values ($1, $2)', [sid, id]);
    const u = { id, sid, email };
    if (profile) await this.as(u, 'select public.save_profile($1, $2)', [profile, '#F59E0B']);
    return u;
  }
  /** Pontosan úgy fut, mint PostgREST alatt: authenticated szerepkör + JWT claimek egy tranzakcióban. */
  async as<T = Record<string, unknown>>(
    u: User | null,
    sql: string,
    args: unknown[] = [],
    o: { client?: pg.Client; claims?: object; hold?: Promise<unknown> } = {},
  ): Promise<T[]> {
    const c = o.client ?? this.admin;
    await c.query('begin');
    try {
      const claims = u
        ? {
            sub: u.id,
            session_id: u.sid,
            role: 'authenticated',
            amr: [{ method: 'otp', timestamp: Math.floor(Date.now() / 1000) }],
            ...o.claims,
          }
        : {};
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
      await c.query(`set local role ${u ? 'authenticated' : 'anon'}`);
      const r = await c.query(sql, args);
      await o.hold;
      await c.query('commit');
      return r.rows as T[];
    } catch (e) {
      await c.query('rollback');
      throw e;
    }
  }
  async garage(owner: User) {
    await this.admin.query('select public.allow_owner($1)', [owner.email]);
    const id = uid();
    const layout = defaultTemplate(uid);
    await this.as(owner, 'select public.create_garage($1, $2)', [id, JSON.stringify(layout)]);
    const loc = async (code: string) =>
      (
        await this.admin.query('select id from public.locations where garage_id = $1 and code = $2', [
          id,
          code,
        ])
      ).rows[0]?.id as string;
    return { id, layout, loc };
  }
  async join(owner: User, garage: string, u: User, role: 'editor' | 'viewer') {
    const [r] = await this.as<{ r: { token: string } }>(
      owner,
      'select public.create_invitation($1, $2, $3) as r',
      [garage, u.email, role],
    );
    const [a] = await this.as<{ r: { ok: boolean } }>(u, 'select public.accept_invitation($1) as r', [
      r!.r.token,
    ]);
    if (!a!.r.ok) throw new Error('join failed');
  }
  async push(
    u: User,
    garage: string,
    ops: Envelope[],
    o: { client?: pg.Client; hold?: Promise<unknown> } = {},
  ): Promise<OpResult[]> {
    const [r] = await this.as<{ r: { results: OpResult[] } }>(
      u,
      'select public.apply_operations($1, $2) as r',
      [garage, JSON.stringify(ops)],
      o,
    );
    return r!.r.results;
  }
  async one(
    u: User,
    garage: string,
    op: Operation,
    extra: Partial<Envelope> = {},
    o: { client?: pg.Client; hold?: Promise<unknown> } = {},
  ) {
    return (await this.push(u, garage, [env(op, extra)], o))[0]!;
  }
  async qty(item: string, loc: string): Promise<number | undefined> {
    return (
      await this.admin.query(
        'select quantity from public.inventory_stock where item_id = $1 and location_id = $2',
        [item, loc],
      )
    ).rows[0]?.quantity;
  }
  async snapshot(u: User, garage: string) {
    const [r] = await this.as<{ r: { seq: number; entities: Record<string, { id: string }[]> } }>(
      u,
      'select public.get_snapshot($1) as r',
      [garage],
    );
    return r!.r;
  }
  async close() {
    await this.admin.end();
  }
}
export const env = (op: Operation, extra: Partial<Envelope> = {}): Envelope => ({
  id: uid(),
  type: op.type,
  payload: op.payload,
  base_seq: 1e9,
  ...extra,
});
export function newItem(
  name: string,
  stock: { location_id: string; quantity: number }[],
  extra: object = {},
): Extract<Operation, { type: 'item.create' }> {
  return {
    type: 'item.create',
    payload: {
      id: uid(),
      name,
      category_id: null,
      note: '',
      purchase_date: null,
      condition: null,
      icon_override: null,
      color_override: null,
      model_override: null,
      size_hint: 'M',
      custom: {},
      tag_ids: [],
      stock,
      ...extra,
    },
  };
}
export const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'ok';
  } catch (e) {
    return (e as Error).message;
  }
};
