import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '@/components/Icon';
import { useLang } from '@/components/LangProvider';
import { uploadImage } from '@/lib/images';
import { supabaseBrowser } from '@/lib/supabase-browser';
import { removeAvatar, setAvatar, updateProfile } from '../shims/api';

export default function Profile({ user }) {
  const { t } = useLang();
  const router = useRouter();
  const [f, setF] = useState({ full_name: user.name, company: user.company, phone: user.phone, email: user.email });
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<any>(null);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const task = (k: string, fn: () => Promise<any>, ok: string) => async (e?: any) => {
    e?.preventDefault?.();
    if (busy) return;
    setBusy(k); setMsg(null);
    try { const r = await fn(); if (r && !r.ok) throw new Error(r.error); if (r) { setMsg({ ok }); router.refresh(); } } catch (err: any) { setMsg({ err: err.message }); }
    setBusy('');
  };
  const pick = (e: any) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) task('photo', async () => setAvatar(await uploadImage(supabaseBrowser(), `avatar/${user.id}`, file, { svg: false })), t('prof.photoSaved'))();
  };
  return (
    <div className="profile">
      <div className="page-head" style={{ marginBottom: 0 }}><div><h1><Icon name="person" /> {t('prof.title')}</h1><p>{t('sx.profLead')}</p></div></div>
      {msg && <div className={'notice ' + (msg.err ? 'err' : 'ok')}>{msg.err || msg.ok}</div>}
      <div className="card">
        <h2><Icon name="camera" />{t('prof.photo')}</h2>
        <div className="photo-row">
          <span className="avatar lg">{user.avatar ? <img src={user.avatar} alt="" /> : (user.name || '?').trim()[0].toUpperCase()}</span>
          <div style={{ display: 'grid', gap: 8 }}>
            <div><b>{user.name}</b><br /><span className="muted small">{user.loginName} · {t('prof.role')}: {t('role.' + user.role)}</span></div>
            <div className="actions">
              <label className="btn btn-sm btn-tonal" style={{ cursor: 'pointer' }}><Icon name="upload" size={16} />{busy === 'photo' ? t('auth.busy') : t('prof.changePhoto')}<input type="file" accept=".png,.jpg,.jpeg,.webp" hidden disabled={!!busy} onChange={pick} /></label>
              {user.avatar && <button className="btn btn-sm btn-text btn-danger" disabled={!!busy} onClick={task('photo', removeAvatar, t('prof.photoSaved'))}><Icon name="delete" size={16} />{t('prof.removePhoto')}</button>}
            </div>
          </div>
        </div>
      </div>
      <form className="card form" onSubmit={task('data', () => updateProfile(f), t('prof.saved'))}>
        <h2><Icon name="person" />{t('prof.data')}</h2>
        <label>{t('f.fullName')}<input required value={f.full_name} onChange={set('full_name')} /></label>
        <div className="row">
          <label>{t('f.company')}<input value={f.company} onChange={set('company')} /></label>
          <label>{t('f.phone')}<input inputMode="tel" value={f.phone} onChange={set('phone')} placeholder={t('f.phonePh')} /></label>
        </div>
        <label>{t('f.email')}<input type="email" value={f.email} onChange={set('email')} /></label>
        <div><button className="btn btn-filled" disabled={!!busy}><Icon name="check" size={18} />{busy === 'data' ? t('auth.busy') : t('prof.save')}</button></div>
      </form>
    </div>
  );
}
