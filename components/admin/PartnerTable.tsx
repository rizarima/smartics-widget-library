'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '../Icon';
import { approvePartner, setPartnerStatus, setRole, createUser, setUserPassword, deleteUser } from '@/lib/admin-actions';
import { ROLES, assignableRoles, canManageAccount } from '@/lib/roles';
import { useLang } from '../LangProvider';
import { roleLabel, fmtDateL } from '@/lib/i18n';

const EMPTY = { email: '', password: '', full_name: '', company: '', phone: '', role: 'member' };

function AddUser({ busy, onSave, onClose, roles }) {
  const [u, setU] = useState(EMPTY);
  const set = k => e => setU({ ...u, [k]: e.target.value });
  const { t } = useLang();
  return (
    <div className="backdrop" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <h2 style={{ marginTop: 0 }}>{t('a.users.add')}</h2>
        <form className="form" onSubmit={e => { e.preventDefault(); onSave(u); }}>
          <label>{t('a.colName')}<input required value={u.full_name} onChange={set('full_name')} /></label>
          <label>{t('a.colEmail')}<input type="email" required value={u.email} onChange={set('email')} /></label>
          <label>{t('f.password')}<span>{t('a.users.pwHint')}</span><input required minLength={6} value={u.password} onChange={set('password')} /></label>
          <div className="row">
            <label>{t('a.colCompany')}<input value={u.company} onChange={set('company')} /></label>
            <label>{t('a.users.phone')}<input value={u.phone} onChange={set('phone')} placeholder="0812…" /></label>
          </div>
          <label>{t('a.colRole')}<select value={u.role} onChange={set('role')}>{roles.map(r => <option key={r} value={r}>{roleLabel(t, r)}{r === 'partner' ? t('a.users.autoApproved') : ''}</option>)}</select></label>
          <div className="actions" style={{ justifyContent: 'flex-end', marginBottom: 0 }}>
            <button type="button" className="btn btn-text" onClick={onClose}>{t('cancel')}</button>
            <button className="btn btn-filled" disabled={busy}><Icon name="add" size={18} />{t('a.add')}</button>
          </div>
        </form>
      </div>
    </div>
  );
}


export default function PartnerTable({ rows, gateway, canManage, me }) {
  const roles = assignableRoles(me.role);
  const { lang, t } = useLang();
  const router = useRouter();
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState(null);
  const [filter, setFilter] = useState('all');
  const [adding, setAdding] = useState(false);
  const run = (fn: () => Promise<any>, after?: (r?: any) => void) => start(async () => { const r = await fn(); if (!r.ok) setMsg({ err: r.error }); else { after?.(r); router.refresh(); } });

  const approve = p => run(() => approvePartner(p.id, location.origin), r => setMsg(r.sent
    ? { ok: t('a.users.approvedSent', { name: p.full_name, phone: p.phone }) }
    : { ok: t('a.users.approved', { name: p.full_name }), wa: r.waUrl, name: p.full_name }));

  const shown = rows.filter(r => filter === 'all' || r.status === filter || (filter === 'staff' && r.role !== 'partner'));
  return (
    <div className="card">
      {msg?.err && <div className="notice err" style={{ marginBottom: 12 }}>{msg.err}</div>}
      {msg?.ok && (
        <div className="notice ok" style={{ marginBottom: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <span>{msg.ok}{msg.wa ? t('a.users.sendWaNote') : ''}</span>
          {msg.wa && <a className="btn btn-wa btn-sm" href={msg.wa} target="_blank" rel="noopener"><Icon name="chat" size={16} />{t('a.users.sendWa', { name: msg.name })}</a>}
        </div>
      )}
      {!gateway && <p className="muted small" style={{ marginTop: 0 }} dangerouslySetInnerHTML={{ __html: t('a.users.noGateway') }} />}
      {adding && <AddUser roles={roles} busy={busy} onClose={() => setAdding(false)} onSave={u => run(() => createUser(u), () => { setAdding(false); setMsg({ ok: t('a.users.created', { email: u.email, role: roleLabel(t, u.role) }) }); })} />}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        {canManage
          ? <button className="btn btn-filled" onClick={() => setAdding(true)}><Icon name="add" size={18} />{t('a.users.add')}</button>
          : <p className="muted small" style={{ margin: 0 }} dangerouslySetInnerHTML={{ __html: t('a.users.noServiceKey') }} />}
      </div>
      <div className="filters" style={{ marginBottom: 10 }}>
        {[['all', t('a.users.f.all')], ['pending', t('a.users.st.pending')], ['approved', t('a.users.st.approved')], ['rejected', t('a.users.st.rejected')], ['staff', t('a.users.f.staff')]].map(([k, l]) => (
          <button key={k} className={'fchip' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)}>{l} <span className="count">{k === 'all' ? rows.length : k === 'staff' ? rows.filter(r => r.role !== 'partner').length : rows.filter(r => r.status === k).length}</span></button>
        ))}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table className="table">
          <thead><tr><th>{t('a.colName')}</th><th>{t('a.colCompany')}</th><th>{t('a.users.colContact')}</th><th>{t('a.colRole')}</th><th>{t('a.colStatus')}</th><th>{t('a.colAction')}</th></tr></thead>
          <tbody>
            {shown.map(p => (
              <tr key={p.id}>
                <td><div className="who-cell"><span className="avatar sm">{p.avatar_url ? <img src={p.avatar_url} alt="" /> : (p.full_name || p.email || '?').trim()[0].toUpperCase()}</span><span><b>{p.full_name || '-'}</b>{p.id === me.id ? t('a.you') : ''}<br /><span className="muted small">{fmtDateL(lang, p.created_at)}</span></span></div></td>
                <td>{p.company || '-'}</td>
                <td className="small">{p.email}<br />{p.phone || '-'}</td>
                <td>
                  {p.id !== me.id && canManageAccount(me, p)
                    ? <select value={p.role} disabled={busy} onChange={e => run(() => setRole(p.id, e.target.value))}>
                        {ROLES.filter(r => r === p.role || roles.includes(r)).map(r => <option key={r} value={r}>{roleLabel(t, r)}</option>)}
                      </select>
                    : <span className={'role-chip r-' + p.role} title={p.id === me.id ? t('a.users.ownRole') : t('a.users.superOnly')}>{roleLabel(t, p.role)}</span>}
                </td>
                <td><span className={'status ' + p.status}>{p.role === 'partner' ? t('a.users.st.' + p.status) : t('a.users.st.active')}</span></td>
                <td>
                  <div className="row-actions">
                    {p.role === 'partner' && p.status !== 'approved' && <button className="btn btn-filled btn-sm" disabled={busy} onClick={() => approve(p)}><Icon name="check" size={16} />{t('a.users.approve')}</button>}
                    {canManage && canManageAccount(me, p) && <button className="btn btn-sm btn-text" disabled={busy} title={t('a.users.changePw')} onClick={() => { const pw = prompt(t('a.users.newPwPrompt', { email: p.email })); if (pw) run(() => setUserPassword(p.id, pw), () => setMsg({ ok: t('a.users.pwChanged', { email: p.email }) })); }}>{t('a.users.changePw')}</button>}
                    {canManage && p.id !== me.id && canManageAccount(me, p) && <button className="btn btn-sm btn-text btn-danger btn-icon" disabled={busy} title={t('a.users.deleteUser')} onClick={() => confirm(t('a.users.confirmDelete', { email: p.email })) && run(() => deleteUser(p.id), () => setMsg({ ok: t('a.users.deleted', { email: p.email }) }))}><Icon name="delete" size={18} /></button>}
                    {p.role === 'partner' && p.status !== 'rejected' && <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => confirm(t('a.users.confirmReject', { name: p.full_name })) && run(() => setPartnerStatus(p.id, 'rejected'))}><Icon name="close" size={16} />{p.status === 'approved' ? t('a.users.revoke') : t('a.users.reject')}</button>}
                  </div>
                </td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={6} className="muted">{t('a.noData')}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
