// Client for the SmartICS ioServer: sign-in, current user and the Public API database endpoint.
import { connection, type Connection } from './connection';

export class SxError extends Error {
  /** true when the same request may work a moment later (no connection, timeout, server busy) */
  retry: boolean;
  code: number;
  constructor(message: string, code = 0, retry = false) { super(message); this.code = code; this.retry = retry; }
}

export const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
/** growing wait with some randomness, so many browsers do not retry at the same moment */
export const backoff = (n: number) => sleep(Math.min(8000, 400 * 2 ** n) * (0.6 + Math.random() * 0.8));

async function http(path: string, init: RequestInit = {}, timeout = 15000): Promise<{ status: number; json: any }> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeout);
  try {
    const res = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...init, signal: ac.signal });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    return { status: res.status, json };
  } catch {
    throw new SxError(ac.signal.aborted ? 'Server SmartICS tidak menjawab (waktu habis).' : 'Tidak ada koneksi ke server SmartICS.', 0, true);
  } finally { clearTimeout(timer); }
}

const post = (path: string, body: unknown, headers: Record<string, string> = {}) => http(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers }, body: JSON.stringify(body) });

// ---------- sign-in with a SmartICS account ----------
export interface SxUser { name: string; admin: boolean; roleName: string }

export async function currentSxUser(): Promise<SxUser | null> {
  for (let n = 0; ; n++) {
    try {
      const r = await http('/api/v1/User');
      if (r.status === 401 || r.status === 403) return null;
      if (r.status !== 200 || !r.json?.name) throw new SxError(`Server SmartICS menjawab ${r.status}.`, r.status, r.status >= 500);
      const role = r.json.role || {};
      const claims = JSON.stringify(role.claims || {});
      const admin = /^(admin|administrator)s?$/i.test(role.name || '') || /"(manageUsers|manageRoles)"(\s*:\s*true|\s*[,\]])/i.test(claims);
      return { name: String(r.json.name), admin, roleName: role.name || '' };
    } catch (e) {
      if (!(e instanceof SxError) || !e.retry || n >= 3) throw e;
      await backoff(n);
    }
  }
}

export async function sxLogin(name: string, password: string) {
  const r = await post('/api/user/login', { name, password });
  if (r.json?.status === 1) return;
  const msg = [].concat(r.json?.messages || r.json?.message || []).join(' ');
  throw new SxError(msg || (r.status >= 500 ? `Server SmartICS menjawab ${r.status}.` : 'Nama user atau password salah.'), r.status);
}
export const sxLogout = () => http('/api/user/logout').catch(() => null);

// ---------- database ----------
export type Cond = { field: string; operator: '=' | '<>' | '>' | '<' | '>=' | '<='; value: unknown };
export type Row = Record<string, any>;

let onExpired: () => Promise<void> = async () => { throw new SxError('Sesi SmartICS berakhir.', 401); };
/** called when a request answers 401: shows the sign-in window over the page and resolves after a new sign-in */
export const setExpiredHandler = (f: () => Promise<void>) => { onExpired = f; };

// at most 4 requests at a time from one browser
let active = 0;
const waiting: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= 4) await new Promise<void>(r => waiting.push(r));
  active++;
  try { return await fn(); } finally { active--; waiting.shift()?.(); }
}

// SmartICS turns a text that looks like an ISO time ("2026-01-02T03:04:05.000Z") into a timestamp, which a TEXT column
// refuses in a filter and stores in another form. So times travel to the database as "2026-01-02 03:04:05.000" (UTC)
// and come back to the pages as ISO again.
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)?$/;
const STORED = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d(:\d\d(\.\d+)?)?)$/;
const DATE_COLUMN = /(_on|_at|_date)$/;
const wire = (v: any): any =>
  typeof v === 'string' ? (ISO.test(v) && !isNaN(Date.parse(v)) ? new Date(v).toISOString().replace('T', ' ').slice(0, -1) : v)
    : Array.isArray(v) ? v.map(wire)
      : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, wire(x)])) : v;
const fromDb = (k: string, v: unknown) => {
  const m = typeof v === 'string' && DATE_COLUMN.test(k) ? STORED.exec(v) : null;
  return m ? new Date(`${m[1]}T${m[2]}Z`).toISOString() : v;
};

/** one database request with the given connection, without the sign-in window (also used to test a connection) */
export async function request(c: Connection, body: Row): Promise<any> {
  const auth: Record<string, string> = c.apiUser ? { Authorization: 'Basic ' + btoa(unescape(encodeURIComponent(c.apiUser + ':' + c.apiPass))) } : {};
  const r = await slot(() => post('/api/v1/database/query', { dbAlias: c.dbAlias, ...wire(body) }, auth));
  if (r.status === 401) throw new SxError(c.apiUser ? 'API_USER' : 'Sesi SmartICS berakhir.', 401);
  if (r.status >= 200 && r.status < 300 && r.json?.success !== false) return r.json;
  const msg = String(r.json?.error?.message || r.json?.message || (typeof r.json?.error === 'string' && r.json.error) || r.json?.errorMessage || r.json?.title || '').slice(0, 300);
  if (r.status === 404 && /connection not found/i.test(msg)) throw new SxError('NO_ALIAS', 404);
  // PostgreSQL answers in its own language, the codes are always the same: no table, no right, wrong password, no database
  if (/\b(42P01|42501|28P01|28000|3D000)\b|does not exist|no such table|no password has been provided|password authentication failed/i.test(msg)) throw new SxError('DB_NOT_READY: ' + msg, r.status);
  throw new SxError(msg || `Server SmartICS menjawab ${r.status}.`, r.status, r.status >= 500 || r.status === 429 || r.status === 408);
}

async function query(body: Row): Promise<any> {
  for (;;) {
    try { return await request(connection, body); } catch (e) {
      // 401: the SmartICS session ended, unless it is the API account that is refused
      if (!(e instanceof SxError) || e.code !== 401) throw e;
      if (e.message === 'API_USER' && await currentSxUser()) throw e;
      await onExpired();
    }
  }
}

const lower = (r: Row) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.toLowerCase(), fromDb(k.toLowerCase(), v)]));
function records(j: any): Row[] {
  const list = Array.isArray(j) ? j : j?.records || j?.Records || j?.data || j?.rows || [];
  return Array.isArray(list) ? list.map(lower) : [];
}

export const MAX_ROWS = 10000;
const and = (w: Cond[]) => ({ AND: w });

/** reads are safe to repeat, so they are retried on a dropped connection or a busy server */
export async function select(table: string, fields: string[], where: Cond[] | { OR: Cond[] } = [], limit = MAX_ROWS): Promise<Row[]> {
  const w = Array.isArray(where) ? (where.length ? and(where) : undefined) : where;
  for (let n = 0; ; n++) {
    try { return records(await query({ table, operation: 'select', fields, ...(w && { where: w }), limit })); } catch (e) {
      if (!(e instanceof SxError) || !e.retry || n >= 4) throw e;
      await backoff(n);
    }
  }
}
// a write is sent once here; db.ts checks what really happened before it repeats one
export const insertOnce = (table: string, row: Row) => query({ table, operation: 'insert', values: [row] });
export const updateOnce = (table: string, set: Row, where: Cond[]) => query({ table, operation: 'update', set, where: and(where) });
export const deleteOnce = (table: string, where: Cond[]) => query({ table, operation: 'delete', where: and(where) });
