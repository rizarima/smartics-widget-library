import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useLang } from '@/components/LangProvider';
import { roleLabel, fmtDateL } from '@/lib/i18n';
import { setActive, setRole } from '../shims/api';

/** accounts come from SmartICS; here an admin only sets the role inside the library, or closes access */
export default function Users({ rows, me }) {
  const { lang, t } = useLang();
  const router = useRouter();
  const [busy, start] = useTransition();
  const [err, setErr] = useState('');
  const run = (fn: () => Promise<any>) => start(async () => { const r = await fn(); setErr(r.ok ? '' : r.error); router.refresh(); });
  return (
    <>
      <div className="page-head"><div><h1>{t('a.nav.users')}</h1><p>{t('sx.usersLead')}</p></div></div>
      <div className="card">
        {err && <div className="notice err" style={{ marginBottom: 12 }}>{err}</div>}
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead><tr><th>{t('a.colName')}</th><th>{t('a.colCompany')}</th><th>{t('a.users.colContact')}</th><th>{t('a.colRole')}</th><th>{t('a.colStatus')}</th></tr></thead>
            <tbody>
              {rows.map(p => {
                const locked = p.id === me.id || p.role === 'superadmin' || (p.role === 'admin' && me.role !== 'superadmin');
                return (
                  <tr key={p.id}>
                    <td><b>{p.full_name || p.login_name}</b>{p.id === me.id ? t('a.you') : ''}<br /><span className="muted small">{p.login_name} · {fmtDateL(lang, p.created_at)}</span></td>
                    <td>{p.company || '-'}</td>
                    <td className="small">{p.email || '-'}<br />{p.phone || '-'}</td>
                    <td>{locked ? <span className={'role-chip r-' + p.role}>{roleLabel(t, p.role)}</span> : (
                      <select value={p.role} disabled={busy} onChange={e => run(() => setRole(p.id, e.target.value))}>
                        {['member', ...(me.role === 'superadmin' ? ['admin'] : [])].map(r => <option key={r} value={r}>{roleLabel(t, r)}</option>)}
                      </select>
                    )}</td>
                    <td><span className={'status ' + p.status}>{t(p.status === 'approved' ? 'a.users.st.active' : 'sx.off')}</span>{' '}
                      {!locked && <button className={'btn btn-sm' + (p.status === 'approved' ? ' btn-danger' : '')} disabled={busy} onClick={() => run(() => setActive(p.id, p.status !== 'approved'))}>{t(p.status === 'approved' ? 'sx.close' : 'sx.open')}</button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
