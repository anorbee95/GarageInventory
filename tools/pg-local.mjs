// Eldobható helyi PostgreSQL klaszter teszthez. Nem érint más adatbázist.
import { execFileSync, spawnSync } from 'node:child_process';
import { chownSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import pg from 'pg';

const ROOT = resolve(import.meta.dirname, '..');
export const PG_PORT = Number(process.env.GIP_PG_PORT ?? 55432);

const isWindows = process.platform === 'win32';
function findBin() {
  if (process.env.PG_BIN) return process.env.PG_BIN;
  const base = isWindows
    ? join(process.env.ProgramFiles ?? 'C:\\Program Files', 'PostgreSQL')
    : '/usr/lib/postgresql';
  if (existsSync(base)) {
    const v = readdirSync(base)
      .filter((d) => /^\d+$/.test(d) && existsSync(join(base, d, 'bin')))
      .sort((a, b) => Number(b) - Number(a))[0];
    if (v) return join(base, v, 'bin');
  }
  return '';
}
const BIN = findBin();
const TMP = isWindows ? tmpdir() : '/tmp';
const DATA = process.env.GIP_PG_DATA ?? join(TMP, 'gip-pg', 'data');
const LOG = join(TMP, 'gip-pg.log');
// A Windows nem ismeri a C.UTF-8 területi beállítást, ott az ICU adja az ékezetes kis- és nagybetűket.
const LOCALE =
  isWindows || process.env.GIP_PG_ICU
    ? ['--locale=C', '--locale-provider=icu', '--icu-locale=und']
    : ['--locale=C.UTF-8'];
const isRoot = process.getuid?.() === 0;
function run(cmd, args, stdio = 'pipe') {
  const full = BIN ? join(BIN, cmd) : cmd;
  // A PostgreSQL rootként nem indul, ezért ilyenkor a „postgres” rendszerfelhasználót használjuk.
  return isRoot
    ? execFileSync('runuser', ['-u', 'postgres', '--', full, ...args], { cwd: TMP, stdio })
    : execFileSync(full, args, { stdio });
}
export function startCluster() {
  if (!BIN && spawnSync('initdb', ['--version']).error)
    throw new Error(
      'Nem található PostgreSQL. Telepítsd (16 vagy újabb), vagy add meg a bin mappáját a PG_BIN környezeti változóban.',
    );
  if (!existsSync(join(DATA, 'PG_VERSION'))) {
    mkdirSync(DATA, { recursive: true });
    if (isRoot) {
      const uid = Number(execFileSync('id', ['-u', 'postgres']).toString());
      chownSync(DATA, uid, uid);
    }
    run('initdb', ['-D', DATA, '-U', 'postgres', '-A', 'trust', '--encoding=UTF8', ...LOCALE]);
  }
  const st = spawnSync(
    isRoot ? 'runuser' : join(BIN, 'pg_ctl'),
    isRoot ? ['-u', 'postgres', '--', join(BIN, 'pg_ctl'), '-D', DATA, 'status'] : ['-D', DATA, 'status'],
    { cwd: TMP },
  );
  if (st.status !== 0)
    try {
      // Az elinduló szerver örökli a csöveket, Windowson ettől a hívás sosem térne vissza: ezért „ignore”.
      run(
        'pg_ctl',
        [
          '-D',
          DATA,
          '-l',
          LOG,
          '-w',
          '-o',
          `-p ${PG_PORT} -h 127.0.0.1 -c unix_socket_directories=`,
          'start',
        ],
        'ignore',
      );
    } catch (e) {
      throw new Error(`A helyi PostgreSQL nem indult el. Részletek: ${LOG}`, { cause: e });
    }
}
export function stopCluster() {
  try {
    run('pg_ctl', ['-D', DATA, '-m', 'fast', 'stop']);
  } catch {
    /* már áll */
  }
  rmSync(DATA, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
export const conn = (database = 'gip') => ({ host: '127.0.0.1', port: PG_PORT, user: 'postgres', database });
export async function resetDatabase(database = 'gip', { until } = {}) {
  const admin = new pg.Client(conn('postgres'));
  await admin.connect();
  await admin.query(`drop database if exists ${database} with (force)`);
  await admin.query(`create database ${database}`);
  await admin.end();
  const db = new pg.Client(conn(database));
  await db.connect();
  await db.query(readFileSync(join(ROOT, 'tools/local-auth-schema.sql'), 'utf8'));
  const dir = join(ROOT, 'supabase/migrations');
  for (const f of readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    if (until && f > until) break;
    await db.query('begin');
    try {
      await db.query(readFileSync(join(dir, f), 'utf8'));
      await db.query('commit');
    } catch (e) {
      await db.query('rollback');
      throw new Error(`${f}: ${e.message} (pozíció: ${e.position ?? '?'}; ${e.where ?? ''})`, { cause: e });
    }
  }
  return db;
}
