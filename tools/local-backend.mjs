// HELYI fejlesztői/teszt háttér Docker nélkül: a Supabase Auth, REST (rpc + egyszerű select) és Functions felület
// itt használt részhalmaza valódi PostgreSQL fölött. Nem éles kiszolgáló; csak 127.0.0.1-en figyel.
import { createHmac, randomInt, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import pg from 'pg';
import { handleInvite } from '../supabase/functions/invite-member/handler.ts';
import { conn, resetDatabase, startCluster } from './pg-local.mjs';

const PORT = Number(process.env.GIP_API_PORT ?? 54321);
const DB = process.env.GIP_DB ?? 'gip_local';
const APP_ORIGIN = process.env.APP_ORIGIN ?? 'http://127.0.0.1:4173';
const COOLDOWN = Number(process.env.GIP_OTP_COOLDOWN ?? 60);
const TEST = process.env.GIP_TEST === '1';
const secret = randomUUID();

startCluster();
const admin = await resetDatabase(DB);
await admin.end();
const pool = new pg.Pool({ ...conn(DB), max: 10 });
const owner = process.env.GIP_OWNER ?? 'tulajdonos@example.test';
await pool.query('select public.allow_owner($1)', [owner]);
await pool.query('insert into auth.users (email) values ($1) on conflict do nothing', [owner]);

const otps = new Map(); // email -> {code, exp, at, tries, type}
const refresh = new Map(); // refresh token -> {uid, sid, amr}
const mails = [];
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const sign = (c) => {
  const h = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(c)}`;
  return `${h}.${createHmac('sha256', secret).update(h).digest('base64url')}`;
};
const verify = (t) => {
  const [h, p, s] = (t ?? '').split('.');
  if (!s || createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url') !== s) return null;
  const c = JSON.parse(Buffer.from(p, 'base64url'));
  return c.exp > Date.now() / 1000 ? c : null;
};
const userJson = (u) => ({
  id: u.id,
  aud: 'authenticated',
  role: 'authenticated',
  email: u.email,
  created_at: u.created_at,
  app_metadata: {},
  user_metadata: {},
});
function issue(u, sid, amr) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const rt = randomUUID();
  refresh.set(rt, { uid: u.id, sid, amr });
  return {
    access_token: sign({
      sub: u.id,
      email: u.email,
      role: 'authenticated',
      session_id: sid,
      amr,
      exp,
      iat: exp - 3600,
    }),
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    refresh_token: rt,
    user: userJson(u),
  };
}
const findUser = async (email) =>
  (await pool.query('select * from auth.users where email = $1', [email.toLowerCase()])).rows[0];
async function asUser(claims, sql, args) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims ?? {})]);
    await c.query(`set local role ${claims ? 'authenticated' : 'anon'}`);
    const r = await c.query(sql, args);
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}
const callRpc = async (claims, fn, args) => {
  if (!/^[a-z_]+$/.test(fn) || !Object.keys(args).every((k) => /^[a-z_]+$/.test(k)))
    throw Object.assign(new Error('bad rpc'), { code: '42883' });
  const keys = Object.keys(args);
  const r = await asUser(
    claims,
    `select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`,
    keys.map((k) => (args[k] && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k])),
  );
  return r.rows[0].r;
};
const sendOtp = (email, type) => {
  const code = String(randomInt(0, 1e6)).padStart(6, '0');
  otps.set(email, { code, type, exp: Date.now() + 600_000, at: Date.now(), tries: 0 });
  if (!TEST) console.log(`[OTP] ${email}: ${code}`);
};
const takeOtp = (email, token) => {
  const o = otps.get(email);
  if (!o || o.exp < Date.now() || o.tries++ >= 5 || o.code !== token) return null;
  otps.delete(email);
  return o;
};

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  const send = (status, body) => {
    // A Supabase Auth hibaformátuma: a kliens az API-verzió fejléc alapján olvassa ki a kódot.
    if (status >= 400 && p.startsWith('/auth/')) body = { ...body, error_code: body?.code };
    res.writeHead(status, {
      'X-Supabase-Api-Version': '2024-01-01',
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': req.headers.origin ?? '*',
      'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] ?? '*',
      'Access-Control-Allow-Methods': '*',
      'Access-Control-Expose-Headers': '*',
    });
    res.end(body === undefined ? '' : JSON.stringify(body));
  };
  if (req.method === 'OPTIONS') return send(204);
  let raw = '';
  for await (const c of req) raw += c;
  let body;
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    return send(400, { message: 'bad json' });
  }
  const claims = verify(req.headers.authorization?.replace('Bearer ', ''));
  try {
    if (TEST && p === '/__test__/otp')
      return send(200, { code: otps.get(url.searchParams.get('email'))?.code ?? null });
    if (TEST && p === '/__test__/mails') return send(200, mails);
    if (TEST && p === '/__test__/sql') return send(200, (await pool.query(body.sql, body.args)).rows);
    if (p === '/auth/v1/otp') {
      const email = String(body.email).toLowerCase();
      const last = otps.get(email);
      if (last && Date.now() - last.at < COOLDOWN * 1000)
        return send(429, { code: 'over_email_send_rate_limit', msg: 'rate limit' });
      if (!(await findUser(email)))
        return send(422, { code: 'otp_disabled', msg: 'Signups not allowed for otp' });
      sendOtp(email, 'email');
      return send(200, {});
    }
    if (p === '/auth/v1/verify') {
      const email = String(body.email).toLowerCase();
      const o = takeOtp(email, body.token);
      if (!o || (body.type === 'email_change') !== (o.type === 'email_change'))
        return send(403, { code: 'otp_expired', msg: 'Token has expired or is invalid' });
      if (o.type === 'email_change')
        await pool.query('update auth.users set email = $1 where id = $2', [email, o.uid]);
      const u = await findUser(email);
      const s = await pool.query('insert into auth.sessions (user_id) values ($1) returning id', [u.id]);
      return send(200, issue(u, s.rows[0].id, [{ method: 'otp', timestamp: Math.floor(Date.now() / 1000) }]));
    }
    if (p === '/auth/v1/token') {
      const r = refresh.get(body.refresh_token);
      refresh.delete(body.refresh_token);
      const u =
        r &&
        (
          await pool.query(
            'select u.* from auth.users u join auth.sessions s on s.user_id = u.id where s.id = $1',
            [r.sid],
          )
        ).rows[0];
      return u
        ? send(200, issue(u, r.sid, r.amr))
        : send(400, { code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
    }
    if (p.startsWith('/auth/v1/') && !claims)
      return send(401, { code: 'no_authorization', msg: 'unauthorized' });
    if (p === '/auth/v1/user') {
      if (req.method === 'PUT' && body.email) {
        const e = body.email.toLowerCase();
        if (await findUser(e)) return send(422, { code: 'email_exists', msg: 'exists' });
        sendOtp(e, 'email_change');
        otps.get(e).uid = claims.sub;
      }
      const u = (await pool.query('select * from auth.users where id = $1', [claims.sub])).rows[0];
      return u ? send(200, userJson(u)) : send(403, { code: 'user_not_found', msg: 'gone' });
    }
    if (p === '/auth/v1/logout') {
      const scope = url.searchParams.get('scope');
      if (scope === 'global') await pool.query('delete from auth.sessions where user_id = $1', [claims.sub]);
      else if (scope === 'others')
        await pool.query('delete from auth.sessions where user_id = $1 and id <> $2', [
          claims.sub,
          claims.session_id,
        ]);
      else await pool.query('delete from auth.sessions where id = $1', [claims.session_id]);
      return send(204);
    }
    if (p.startsWith('/rest/v1/rpc/')) {
      const r = await callRpc(claims, p.slice(13), body);
      return r === undefined || r === '' ? send(204) : send(200, r);
    }
    if (p.startsWith('/rest/v1/') && req.method === 'GET') {
      const table = p.slice(9);
      const args = [];
      const w = [];
      if (!/^[a-z_]+$/.test(table)) return send(404, {});
      for (const [k, v] of url.searchParams)
        if (/^[a-z_]+$/.test(k) && v.startsWith('eq.')) {
          args.push(v.slice(3));
          w.push(`${k} = $${args.length}`);
        } else if (/^[a-z_]+$/.test(k) && v === 'is.null') w.push(`${k} is null`);
      const cols = (url.searchParams.get('select') ?? '*').replace(/[^a-z_,*]/g, '');
      const ord = /^([a-z_]+)\.(asc|desc)$/.exec(url.searchParams.get('order') ?? '');
      return send(
        200,
        (
          await asUser(
            claims,
            `select ${cols} from public.${table} ${w.length ? 'where ' + w.join(' and ') : ''} ${ord ? `order by ${ord[1]} ${ord[2]}` : ''} limit 1000`,
            args,
          )
        ).rows,
      );
    }
    if (p === '/functions/v1/invite-member') {
      if (!claims) return send(401, { code: 'not_authenticated' });
      const r = await handleInvite(body, {
        appOrigin: APP_ORIGIN,
        createInvitation: (p_garage, p_email, p_role) =>
          callRpc(claims, 'create_invitation', { p_garage, p_email, p_role }),
        revokeInvitation: (p_id) => callRpc(claims, 'revoke_invitation', { p_id }),
        ensureUser: async (email) => {
          await pool.query('insert into auth.users (email) values ($1) on conflict do nothing', [email]);
        },
        sendMail: async (m) => {
          mails.push(m);
          if (!TEST) console.log(`[LEVÉL] ${m.to}: ${m.text}`);
        },
      });
      return send(r.status, r.body);
    }
    send(404, { message: 'not found' });
  } catch (e) {
    send(e.code === '42501' ? 403 : 400, {
      code: e.code ?? 'XX000',
      message: e.message,
      details: e.detail ?? null,
    });
  }
}).listen(PORT, '127.0.0.1', () =>
  console.log(`Helyi háttér: http://127.0.0.1:${PORT}  (tulajdonos: ${owner})`),
);
