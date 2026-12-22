// Set up the database connection, the same way SmartEAM does: test the alias, create the tables, check the system,
// then download the private config.js for the server. Only for the SmartICS administrator.
import { useState } from 'react';
import Icon from '@/components/Icon';
import schema from '../../schema.sql';
import { CONFIG_PATH, configFile, connection, connectionError, type Connection } from '../connection';
import { DEFS, uid } from '../db';
import { explain, getT } from '../shims/lang';
import { request, SxError, type Row } from '../sx';

const TABLES: Row = {
  ...Object.fromEntries(Object.values(DEFS).map(d => [d.table, [...new Set([...Object.values(d.cols), ...(d.fixed ? Object.keys(d.fixed) : [])])]])),
  swl_files: ['file_id', 'data_text', 'created_on', 'created_by'],
  swl_widget_versions: ['version_id', 'slug', 'saved_on', 'saved_by_name', 'reason_text', 'row_json'],
};
const notReady = (e: unknown) => e instanceof SxError && e.message.startsWith('DB_NOT_READY');
const why = (e: unknown) => (e instanceof SxError && e.message.startsWith('DB_NOT_READY') ? e.message.slice(14) : explain(e));
const one = (field: string, value: unknown) => ({ AND: [{ field, operator: '=', value }] });

/** every table and column, then one row written, changed, read back and removed again */
async function check(c: Connection) {
  const rows: { table: string; err: string }[] = [];
  for (const [table, fields] of Object.entries(TABLES)) {
    try { await request(c, { table, operation: 'select', fields, limit: 1 }); rows.push({ table, err: '' }); } catch (e) {
      if (!(e instanceof SxError) || e.message === 'NO_ALIAS' || e.code === 401) throw e;
      rows.push({ table, err: why(e) });
    }
  }
  let write = '';
  if (rows.every(r => !r.err)) {
    const id = 'ping-' + uid(), t = new Date().toISOString(), where = one('draft_id', id), table = 'swl_drafts';
    try {
      await request(c, { table, operation: 'insert', values: [{ draft_id: id, owner_key: '__ping__', draft_name: 'tes koneksi', svg_text: '-', created_on: t, updated_on: t, rev: '1' }] });
      await request(c, { table, operation: 'update', set: { rev: '2' }, where });
      const r = await request(c, { table, operation: 'select', fields: ['rev'], where, limit: 1 });
      if (!JSON.stringify(r).includes('"2"')) write = 'UPDATE';
      await request(c, { table, operation: 'delete', where });
    } catch (e) { write = why(e); }
  }
  return { rows, write };
}

// statements of schema.sql; a ";" inside a $$ block does not end a statement
const statements = () => schema.replace(/^\s*--.*$/gm, '').split('$$').reduce<string[]>((out, part, i) => {
  if (i % 2) out[out.length - 1] += '$$' + part + '$$';
  else part.split(';').forEach((s, k) => { if (k || !out.length) out.push(s); else out[out.length - 1] += s; });
  return out;
}, []).map(s => s.trim()).filter(Boolean);

/** a script for the SmartICS Script Editor: it uses the database login SmartICS already has, so no password is in it */
export const setupScript = (alias: string) => `// Widget Library: creates the swl_* tables in database alias ${JSON.stringify(alias)}.
// SmartICS Script Editor: new script, paste this file, trigger "Run periodically", period 3000 ms, run it.
// Wait for "[Widget Library] OK" in the console, then stop the script. Safe to run again, it never deletes data.
const ALIAS = ${JSON.stringify(alias)};
const SQL = ${JSON.stringify(statements())};

var op = null, i = 0, fails = [];
var log = (m) => { try { server.console.log('[Widget Library] ' + m) } catch (e) { } };

// Entry point, don't delete!
function main() {
    if (i > SQL.length) return;
    if (op !== null) {
        const r = server.operations.get([op]);
        const o = r && r[0];
        if (o && o.status.code === 1) return;                       // still running
        if (!o || o.status.code !== 0) fails.push((i + 1) + ': ' + (o ? o.status.message : 'operation not found'));
        op = null; i++;
    }
    if (i < SQL.length) { op = server.db.query(ALIAS, SQL[i]); return; }
    i++;
    log(fails.length ? fails.length + ' of ' + SQL.length + ' failed: ' + fails.join(' / ') : 'OK - all tables are ready');
}
`;

function save(name: string, text: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export default function ConnectionPage({ allowed }: { allowed: boolean }) {
  const { t } = getT();
  const [f, setF] = useState<Connection>({ ...connection });
  const [busy, setBusy] = useState('');
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [sys, setSys] = useState<Awaited<ReturnType<typeof check>> | null>(null);
  if (!allowed) return <div className="notice">{t('cn.only')}</div>;

  const c = { ...f, dbAlias: f.dbAlias.trim() };
  const field = (k: keyof Connection, label: string, type = 'text') => (
    <label>{t(label)}<input type={type} value={f[k]} autoComplete="off" spellCheck={false} onChange={e => { setF({ ...f, [k]: e.target.value }); setTest(null); setSys(null); }} /></label>
  );
  const step = async (name: string, fn: () => Promise<void>) => {
    if (busy || !c.dbAlias) return;
    setBusy(name);
    try { await fn(); } catch (e) { setTest({ ok: false, text: explainFor(e) }); } finally { setBusy(''); }
  };
  const explainFor = (e: unknown) => (e instanceof SxError && e.message === 'NO_ALIAS' ? t('sx.noAlias', { db: c.dbAlias }) : why(e));
  const testNow = () => step('test', async () => {
    setTest(null);
    try { await request(c, { table: 'swl_users', operation: 'select', fields: ['user_key'], limit: 1 }); setTest({ ok: true, text: t('cn.okReady', { db: c.dbAlias }) }); } catch (e) {
      if (!notReady(e)) throw e;
      setTest({ ok: true, text: t('cn.okNoTables', { db: c.dbAlias }) + ' (' + why(e) + ')' });
    }
  });
  const checkNow = () => step('check', async () => { setSys(null); setTest(null); setSys(await check(c)); });
  const bad = sys?.rows.filter(r => r.err).length || 0;
  const head = (n: number, key: string) => <div className="section-head"><h2>{n}. {t(key)}</h2></div>;

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="page-head" style={{ marginBottom: 0 }}><div><h1>{t('cn.nav')}</h1><p>{t('cn.lead')}</p></div></div>
      {connectionError && <div className="notice err">{t('cn.badFile', { f: connectionError })}</div>}
      <div className="card">
        {head(1, 'cn.s1')}
        <form className="form" onSubmit={e => { e.preventDefault(); testNow(); }}>
          {field('dbAlias', 'cn.alias')}
          <div className="row">{field('apiUser', 'cn.apiUser')}{field('apiPass', 'cn.apiPass', 'password')}</div>
          <p className="muted small" style={{ margin: 0 }}>{t('cn.apiHint')}</p>
          <div className="actions" style={{ margin: 0 }}><button className="btn btn-filled" disabled={!!busy || !c.dbAlias}><Icon name="check" size={18} />{t('cn.s1')}</button></div>
        </form>
        {test && <div className={'notice ' + (test.ok ? 'ok' : 'err')} role="status" style={{ marginTop: 12 }}>{test.text}</div>}
      </div>
      <div className="card">
        {head(2, 'cn.s2')}
        <p className="muted">{t('cn.tablesHint')}</p>
        <div className="actions" style={{ margin: 0 }}><button type="button" className="btn btn-tonal" disabled={!c.dbAlias} onClick={() => save(`widget_library_setup_${c.dbAlias.replace(/[^\w-]/g, '_')}.js`, setupScript(c.dbAlias), 'text/javascript')}><Icon name="download" size={18} />{t('cn.script')}</button></div>
        <p className="small">{t('cn.scriptHow')}</p>
        <div className="actions" style={{ margin: 0 }}><button type="button" className="btn" onClick={() => save('swl-schema.sql', schema, 'application/sql')}><Icon name="download" size={18} />{t('cn.sql')}</button></div>
        <p className="small" style={{ marginBottom: 0 }}>{t('cn.sqlHow')}</p>
      </div>
      <div className="card">
        {head(3, 'cn.s3')}
        <div className="actions" style={{ margin: 0 }}><button type="button" className="btn btn-filled" disabled={!!busy || !c.dbAlias} onClick={checkNow}><Icon name="search" size={18} />{t('cn.s3')}</button></div>
        {sys && <>
          <table className="table" style={{ marginTop: 12 }}><thead><tr><th>{t('cn.table')}</th><th>{t('a.colStatus')}</th></tr></thead>
            <tbody>{sys.rows.map(r => <tr key={r.table}><td><code>{r.table}</code></td><td className="small">{r.err || t('cn.tblOk')}</td></tr>)}</tbody></table>
          <div className={'notice ' + (bad || sys.write ? 'err' : 'ok')} role="status">{bad ? t('cn.sysBad', { n: bad }) : sys.write ? t('cn.writeFail', { e: sys.write }) : t('cn.sysOk')}</div>
        </>}
      </div>
      <div className="card">
        {head(4, 'cn.s4')}
        <div className="actions" style={{ margin: 0 }}>
          <button type="button" className="btn btn-filled" disabled={!c.dbAlias} onClick={() => save('config.js', configFile(c), 'text/javascript')}><Icon name="download" size={18} />{t('cn.download')}</button>
          <button type="button" className="btn btn-text" onClick={() => location.reload()}>{t('cn.reload')}</button>
        </div>
        <p className="small" style={{ marginBottom: 0 }}>{t('cn.saveHow', { f: CONFIG_PATH })}</p>
      </div>
    </div>
  );
}
