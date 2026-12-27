import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { code, newItem, open, uid, type TestDb, type User } from './helpers';

let db: TestDb,
  owner: User,
  editor: User,
  viewer: User,
  stranger: User,
  g: Awaited<ReturnType<TestDb['garage']>>,
  h: typeof g;
beforeAll(async () => {
  db = await open('gip_sec');
  [owner, editor, viewer, stranger] = await Promise.all([0, 1, 2, 3].map(() => null)).then(async () => [
    await db.user('owner@example.test'),
    await db.user('editor@example.test'),
    await db.user('viewer@example.test'),
    await db.user('stranger@example.test'),
  ]);
  g = await db.garage(owner);
  h = await db.garage(stranger);
  await db.join(owner, g.id, editor, 'editor');
  await db.join(owner, g.id, viewer, 'viewer');
  await db.one(owner, g.id, newItem('Titkos', [{ location_id: await g.loc('B1-P1'), quantity: 1 }]));
});
afterAll(() => db.close());
const role = async (u: User) =>
  (
    await db.admin.query('select role from public.garage_members where garage_id = $1 and user_id = $2', [
      g.id,
      u.id,
    ])
  ).rows[0]?.role;

describe('TEST-DB-012 / TEST-QA-006 RLS és grant audit', () => {
  it('minden publikus táblán RLS, írási jog senkinek; anon semmihez nem fér', async () => {
    const t = (
      await db.admin.query(
        "select c.relname, c.relrowsecurity from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p')",
      )
    ).rows;
    expect(t.length).toBeGreaterThan(20);
    expect(t.filter((x) => !x.relrowsecurity)).toEqual([]);
    const w = await db.admin.query(
      "select table_name, grantee, privilege_type from information_schema.role_table_grants where table_schema in ('public','private') and grantee in ('anon','authenticated','PUBLIC') and privilege_type <> 'SELECT'",
    );
    expect(w.rows).toEqual([]);
    const anon = await db.admin.query(
      "select routine_name from information_schema.role_routine_grants where routine_schema in ('public','private') and grantee in ('anon','PUBLIC')",
    );
    expect(anon.rows).toEqual([]);
    for (const x of t)
      await expect(db.as(null, `select * from public.${x.relname}`)).rejects.toThrow(/permission denied/);
  });
  it('minden definer függvény rögzített search_path-szal fut, és nincs nézet', async () => {
    const f = await db.admin.query(
      "select p.proname from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace) and not coalesce(p.proconfig @> array['search_path=\"\"'], false)",
    );
    expect(f.rows).toEqual([]);
    expect(
      (await db.admin.query("select 1 from pg_views where schemaname in ('public','private')")).rowCount,
    ).toBe(0);
    const pub = await db.admin.query(
      "select proname from pg_proc where pronamespace = 'public'::regnamespace and prosecdef",
    );
    expect(pub.rows).toEqual([{ proname: 'allow_owner' }]); // csak service_role hívhatja
    await expect(db.as(owner, "select public.allow_owner('x@example.test')")).rejects.toThrow(
      /permission denied/,
    );
  });
  it('idegen garázstag egyetlen táblából sem lát sort, és RPC-n sem jut be', async () => {
    const tables = (
      await db.admin.query(
        "select table_name from information_schema.columns where table_schema = 'public' and column_name = 'garage_id'",
      )
    ).rows.map((r) => r.table_name as string);
    for (const t of tables) {
      if (t === 'change_log') {
        await expect(db.as(stranger, 'select * from public.change_log')).rejects.toThrow(/permission denied/);
        continue;
      }
      expect(await db.as(stranger, `select garage_id from public.${t} where garage_id = $1`, [g.id])).toEqual(
        [],
      );
    }
    expect(await db.as(stranger, 'select id from public.garages where id = $1', [g.id])).toEqual([]);
    expect(
      await db.as(stranger, 'select user_id from public.profiles where user_id = $1', [owner.id]),
    ).toEqual([]);
    for (const [sql, args] of [
      ['select public.get_snapshot($1)', [g.id]],
      ['select public.pull_changes($1, 0)', [g.id]],
      ["select public.apply_operations($1, '[]')", [g.id]],
      ["select public.create_invitation($1, 'a@b.hu', 'viewer')", [g.id]],
    ] as const)
      expect(await code(db.as(stranger, sql, [...args]))).toBe('not_member');
  });
  it('idegen garázs azonosítóival a saját garázson belül sem lehet hivatkozni', async () => {
    const foreign = await g.loc('B1-P1');
    expect((await db.one(stranger, h.id, newItem('X', [{ location_id: foreign, quantity: 1 }]))).code).toBe(
      'location_deleted',
    );
    const item = (await db.admin.query('select id from public.items where garage_id = $1', [g.id])).rows[0]
      .id;
    expect((await db.one(stranger, h.id, { type: 'item.delete', payload: { id: item } })).status).toBe(
      'applied',
    ); // nem talált: nincs hatás
    expect((await db.admin.query('select 1 from public.items where id = $1', [item])).rowCount).toBe(1);
    expect(
      (
        await db.one(stranger, h.id, {
          type: 'stock.adjust',
          payload: { item_id: item, location_id: await h.loc('B1-P1'), delta: 1 },
        })
      ).code,
    ).toBe('item_deleted');
    const cat = (
      await db.admin.query('select id from public.categories where garage_id = $1 limit 1', [g.id])
    ).rows[0].id;
    expect(
      (
        await db.one(
          stranger,
          h.id,
          newItem('X', [{ location_id: await h.loc('B1-P1'), quantity: 1 }], { category_id: cat }),
        )
      ).status,
    ).toBe('rejected');
  });
  it('közvetlen táblaírás és token hash olvasás tiltott a tulajdonosnak is', async () => {
    await expect(db.as(owner, 'update public.inventory_stock set quantity = 999')).rejects.toThrow(
      /permission denied/,
    );
    await expect(db.as(editor, "update public.garage_members set role = 'owner'")).rejects.toThrow(
      /permission denied/,
    );
    await expect(db.as(owner, 'select token_hash from public.invitations')).rejects.toThrow(
      /permission denied/,
    );
    expect(await db.as(editor, 'select id from public.invitations')).toEqual([]);
  });
  it('JWT metaadat nem ad szerepet; visszavont session nem elég', async () => {
    const claims = {
      user_metadata: { role: 'owner' },
      app_metadata: { role: 'owner', garage_id: g.id },
      role: 'authenticated',
    };
    expect(
      await code(
        db.as(viewer, "select public.create_invitation($1, 'a@b.hu', 'viewer')", [g.id], { claims }),
      ),
    ).toBe('forbidden');
    expect(await code(db.as({ ...owner, sid: uid() }, 'select public.get_snapshot($1)', [g.id]))).toBe(
      'session_revoked',
    );
  });
});

describe('TEST-AUTH-005/006/007 meghívás és tagság', () => {
  const invite = async (email: string, u = owner) =>
    (
      await db.as<{ r: { id: string; token: string } }>(
        u,
        "select public.create_invitation($1, $2, 'editor') as r",
        [g.id, email],
      )
    )[0]!.r;
  const accept = async (u: User, token: string) =>
    (
      await db.as<{ r: { ok: boolean; code?: string } }>(u, 'select public.accept_invitation($1) as r', [
        token,
      ])
    )[0]!.r;
  it('csak tulajdonos hívhat meg; a token e-mailhez kötött, egyszeri, visszavonható, lejár', async () => {
    const guest = await db.user('guest@example.test');
    expect(await code(invite('z@example.test', editor))).toBe('forbidden');
    const first = await invite('Guest@Example.test');
    const second = await invite('guest@example.test');
    expect(await accept(guest, first.token)).toMatchObject({ ok: false, code: 'invitation_invalid' }); // újraküldés érvényteleníti
    expect(await accept(stranger, second.token)).toMatchObject({ ok: false }); // más e-mail
    expect(await accept(guest, second.token)).toMatchObject({ ok: true });
    expect(await accept(guest, second.token)).toMatchObject({ ok: false }); // felhasznált
    expect(await role(guest)).toBe('editor');
    await db.as(guest, 'select public.remove_member($1, $2)', [g.id, guest.id]); // kilépés
    const third = await invite('guest@example.test');
    await db.as(owner, 'select public.revoke_invitation($1)', [third.id]);
    expect(await accept(guest, third.token)).toMatchObject({ ok: false });
    const fourth = await invite('guest@example.test');
    await db.admin.query(
      "update public.invitations set expires_at = now() - interval '1 second' where id = $1",
      [fourth.id],
    );
    expect(await accept(guest, fourth.token)).toMatchObject({ ok: false });
    for (let i = 0; i < 8; i++) await accept(guest, 'rossz');
    expect(await accept(guest, 'rossz')).toMatchObject({ code: 'rate_limited' });
  });
  it('szerepemelés és tulajdonátadás csak tulajdonosnak, friss OTP-vel', async () => {
    expect(
      await code(db.as(editor, "select public.set_member_role($1, $2, 'viewer')", [g.id, viewer.id])),
    ).toBe('forbidden');
    expect(
      await code(db.as(owner, "select public.set_member_role($1, $2, 'owner')", [g.id, viewer.id])),
    ).toBe('use_transfer');
    expect(await code(db.as(editor, 'select public.transfer_ownership($1, $2)', [g.id, editor.id]))).toBe(
      'forbidden',
    );
    const old = { amr: [{ method: 'otp', timestamp: Math.floor(Date.now() / 1000) - 3600 }] };
    expect(
      await code(
        db.as(owner, 'select public.transfer_ownership($1, $2)', [g.id, editor.id], { claims: old }),
      ),
    ).toBe('reauth_required');
    expect(await code(db.as(owner, 'select public.remove_member($1, $2)', [g.id, owner.id]))).toBe(
      'owner_must_transfer',
    );
    expect(await code(db.as(owner, 'select public.delete_account()'))).toBe('owner_must_transfer');
  });
  it('két párhuzamos átadásból pontosan egy tulajdonos lesz', async () => {
    const [c1, c2] = [await db.client(), await db.client()];
    const rs = await Promise.all(
      [
        [c1, editor],
        [c2, viewer],
      ].map(([c, u]) =>
        code(
          db.as(owner, 'select public.transfer_ownership($1, $2)', [g.id, (u as User).id], {
            client: c as typeof c1,
          }),
        ),
      ),
    );
    expect(rs.sort()).toEqual(['forbidden', 'ok']);
    expect(
      (
        await db.admin.query(
          "select count(*)::int as n from public.garage_members where garage_id = $1 and role = 'owner'",
          [g.id],
        )
      ).rows[0].n,
    ).toBe(1);
    const now = (await role(editor)) === 'owner' ? editor : viewer;
    await db.as(now, 'select public.transfer_ownership($1, $2)', [g.id, owner.id]);
    if (now === viewer)
      await db.as(owner, "select public.set_member_role($1, $2, 'viewer')", [g.id, viewer.id]);
    await Promise.all([c1.end(), c2.end()]);
  });
});

describe('TEST-AUTH-008/009/010 visszavonás, fiók- és garázstörlés', () => {
  it('eltávolított tag függő művelete elutasítva', async () => {
    await db.as(owner, 'select public.remove_member($1, $2)', [g.id, viewer.id]);
    expect(await code(db.push(viewer, g.id, []))).toBe('not_member');
  });
  it('fióktörlés: export, anonimizálás, a közös tárgy marad', async () => {
    const it = newItem('Közös fúró', [{ location_id: await g.loc('B1-P1'), quantity: 1 }]);
    await db.one(editor, g.id, it);
    const [x] = await db.as<{ r: { account: { email: string }; activity: unknown[] } }>(
      editor,
      'select public.export_my_data() as r',
    );
    expect(x!.r.account.email).toBe(editor.email);
    expect(x!.r.activity.length).toBeGreaterThan(0);
    await db.as(editor, 'select public.delete_account()');
    expect((await db.admin.query('select 1 from auth.users where id = $1', [editor.id])).rowCount).toBe(0);
    expect(
      (await db.admin.query('select created_by from public.items where id = $1', [it.payload.id])).rows,
    ).toEqual([{ created_by: null }]);
    expect(
      (await db.admin.query('select actor_id from public.item_history where item_id = $1', [it.payload.id]))
        .rows,
    ).toEqual([{ actor_id: null }]);
    const left = await db.admin.query('select 1 from private.operation_receipts where user_id = $1', [
      editor.id,
    ]);
    expect(left.rowCount).toBe(0);
  });
  it('garázstörlés csak pontos névvel, minden adat eltűnik', async () => {
    expect(await code(db.as(owner, "select public.delete_garage($1, 'más')", [g.id]))).toBe('name_mismatch');
    await db.as(owner, "select public.delete_garage($1, 'Saját garázs')", [g.id]);
    for (const t of ['locations', 'items', 'garage_members', 'change_log', 'item_history'])
      expect((await db.admin.query(`select 1 from public.${t} where garage_id = $1`, [g.id])).rowCount).toBe(
        0,
      );
    expect((await db.admin.query('select 1 from public.garages where id = $1', [h.id])).rowCount).toBe(1);
  });
  it('nem engedélyezett e-mail nem hozhat létre garázst', async () => {
    const u = await db.user('nemengedelyezett@example.test');
    expect(
      await code(db.as(u, 'select public.create_garage($1, $2)', [uid(), JSON.stringify(h.layout)])),
    ).toBe('garage_creation_forbidden');
  });
});
