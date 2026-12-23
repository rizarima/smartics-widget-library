// TEST ONLY: a stand-in for the SmartICS ioServer. Static files, sign-in cookie, /private/ only when signed in,
// and POST /api/v1/database/query on a PostgreSQL database that has smartics/schema.sql.
// Same limits as the real one: no order, no offset, at most 10,000 rows, SQL keywords refused, HTTP 200 can say success:false.
//   PGURL=postgres://swl_app:...@localhost:5432/swl  node smartics/test/mock.mjs     -> http://localhost:5001/public/widget-library/
// Test accounts: admin / test, engineer / test, user1..user200 / test
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pg from 'pg';

const DIST = resolve(dirname(fileURLToPath(import.meta.url)), '../dist');
const KEYWORDS = new Set(['key', 'value', 'order', 'user', 'group', 'select', 'from', 'where', 'table', 'desc', 'asc', 'limit', 'offset', 'and', 'or', 'not', 'null']);
const COMPARE = new Set(['=', '<>', '>', '<', '>=', '<=']);

function name(s) {
  if (!/^[A-Za-z_]\w*$/.test(String(s))) throw new Error('bad identifier ' + s);
  if (KEYWORDS.has(String(s).toLowerCase())) throw new Error('Identifier cannot be a SQL keyword: ' + s);
  return '"' + s + '"';
}

// like the real server: a text that looks like an ISO time becomes a timestamp
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)?$/;
function param(v, params) {
  if (typeof v !== 'string' || !ISO.test(v)) { params.push(v); return '$' + params.length; }
  params.push(new Date(v).toISOString().replace('T', ' ').slice(0, -1));
  return '$' + params.length + '::timestamp';
}

function where(w, params) {
  if (!w) return '';
  const part = n => {
    const k = Object.keys(n)[0];
    if (k === 'AND' || k === 'OR') return '(' + n[k].map(part).join(' ' + k + ' ') + ')';
    if (!COMPARE.has(n.operator)) throw new Error('bad operator ' + n.operator);
    return name(n.field) + ' ' + n.operator + ' ' + param(n.value, params);
  };
  return ' WHERE ' + part(w);
}

const oops = (code, message) => ({ success: false, error: { code, message }, records: [], meta: null });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };

/**
 * opts: port, pgurl, poolSize, delay (ms per query).
 * ctl.fail(request, user) lets a test break things: 'drop' (never done), 'late' (done, answer lost), 500, or undefined.
 */
export async function startMock(opts = {}) {
  const pool = new pg.Pool({ connectionString: opts.pgurl || process.env.PGURL, max: opts.poolSize || 10 });
  const sessions = new Map();
  const stat = { queries: 0, files: 0, errors: 0 };
  const ctl = { stat, sessions, pool, fail: null, delay: opts.delay || 0, alias: 'SWL_DB' };
  const cookie = req => (/(?:^|;\s*)sx_sid=([^;]+)/.exec(req.headers.cookie || '') || [])[1];

  async function run(b) {
    const params = [];
    const table = name(b.table);
    const value = v => param(v, params);
    if (b.operation === 'select') {
      const limit = Math.min(10000, b.limit || 1000);
      // rows come back in whatever order the table gives them, like the real server
      const r = await pool.query('SELECT ' + b.fields.map(name).join(',') + ' FROM ' + table + where(b.where, params) + ' LIMIT ' + limit, params);
      return { success: true, records: r.rows };
    }
    let sql;
    if (b.operation === 'insert') {
      const cols = Object.keys(b.values[0]);
      sql = 'INSERT INTO ' + table + ' (' + cols.map(name).join(',') + ') VALUES ' + b.values.map(row => '(' + cols.map(c => value(row[c])).join(',') + ')').join(',');
    } else {
      if (!b.where) throw new Error('where required');
      if (b.operation === 'update') sql = 'UPDATE ' + table + ' SET ' + Object.keys(b.set).map(c => name(c) + '=' + value(b.set[c])).join(',') + where(b.where, params);
      else if (b.operation === 'delete') sql = 'DELETE FROM ' + table + where(b.where, params);
      else throw new Error('bad operation');
    }
    const r = await pool.query(sql, params);
    return { success: true, rowsAffected: r.rowCount };
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://x');
    const send = (code, o, headers = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...headers }); res.end(o === undefined ? '' : JSON.stringify(o)); };
    const body = async () => { const parts = []; for await (const c of req) parts.push(c); return JSON.parse(Buffer.concat(parts).toString() || 'null'); };

    if (url.pathname === '/api/user/login') {
      const b = await body();
      if (!/^(admin|engineer|user\d+)$/i.test(b.name) || b.password !== 'test') return send(200, { status: 0, messages: ['The password is incorrect. 4 attempts left'] });
      const s = randomBytes(12).toString('hex');
      sessions.set(s, b.name);
      return send(200, { status: 1 }, { 'Set-Cookie': 'sx_sid=' + s + '; Path=/; HttpOnly; SameSite=Lax' });
    }
    if (url.pathname === '/api/user/logout') { sessions.delete(cookie(req)); return send(200, { status: 1 }); }

    const me = sessions.get(cookie(req));
    if (url.pathname === '/api/v1/User') return me ? send(200, { id: 'x', name: me, role: { name: /^admin$/i.test(me) ? 'Admin' : 'Operator', claims: {} } }) : send(401);

    if (url.pathname === '/api/v1/database/query') {
      if (!me) return send(401);
      const basic = /^Basic (.+)$/.exec(req.headers.authorization || '');
      if (basic && Buffer.from(basic[1], 'base64').toString() !== 'apiuser:apipass') return send(401);
      const b = await body();
      stat.queries++;
      if (b.dbAlias !== ctl.alias) return send(404, oops(404, 'Database connection not found'));
      const broken = ctl.fail ? ctl.fail(b, me) : undefined;
      if (broken === 'drop') return req.socket.destroy();
      if (broken === 500) return send(500, oops(500, 'busy'));
      if (ctl.delay) await new Promise(r => setTimeout(r, ctl.delay * (0.5 + Math.random())));
      try {
        const r = await run(b);
        if (broken === 'late') return req.socket.destroy();
        return send(200, r);
      } catch (e) {
        stat.errors++;
        if (/keyword|identifier|operator|required/.test(e.message)) return send(400, oops(400, e.message));
        return send(e.code === '23505' ? 500 : 200, oops(500, `Query execution failed: ${e.code || ''}: ${e.message}`));
      }
    }

    const m = /^\/(public|private)\/(.*)$/.exec(decodeURIComponent(url.pathname));
    if (!m) return send(404);
    if (m[1] === 'private' && !me) return send(401);
    const file = join(DIST, m[1], normalize('/' + m[2]));
    let size;
    try { const s = statSync(file); if (!s.isFile()) return send(404); size = s.size; } catch { return send(404); }
    stat.files++;
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream', 'Content-Length': size, 'Cache-Control': 'public, max-age=3600', 'X-Frame-Options': 'sameorigin' });
    createReadStream(file).pipe(res);
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch(e => { stat.errors++; if (!res.headersSent) { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ success: false, message: String(e.message) })); } });
  });
  server.keepAliveTimeout = 30000;
  await new Promise(r => server.listen(opts.port ?? 5001, r));
  ctl.port = server.address().port;
  ctl.close = async () => { server.closeAllConnections(); server.close(); await pool.end(); };
  return ctl;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const m = await startMock({ port: Number(process.env.PORT || 5001) });
  console.log('mock ioServer on http://localhost:' + m.port + '/public/widget-library/index.html');
}
