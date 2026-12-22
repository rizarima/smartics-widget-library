import { useState } from 'react';
import Icon from '@/components/Icon';
import { useLang } from '@/components/LangProvider';
import { explain } from '../shims/lang';
import { sxLogin } from '../sx';

/** SmartICS account sign-in. over: shown on top of a page whose session ended, so nothing typed there is lost */
export default function Login({ onDone, over }: { onDone: () => Promise<void> | void; over?: string }) {
  const { t } = useLang();
  const [f, setF] = useState({ name: over || '', password: '' });
  const [s, setS] = useState({ busy: false, err: '' });
  const submit = async e => {
    e.preventDefault();
    if (s.busy) return;
    setS({ busy: true, err: '' });
    try { await sxLogin(f.name.trim(), f.password); await onDone(); } catch (err: any) { setS({ busy: false, err: explain(err) }); return; }
    setS({ busy: false, err: '' });
  };
  return (
    <div className="auth"><div className="card">
      <div className="auth-icon"><Icon name="login" size={26} /></div><h1>{t('nav.login')}</h1>
      <p className="muted">{t(over ? 'sx.loginAgain' : 'sx.loginLead')}</p>
      <form className="form" onSubmit={submit}>
        <label>{t('sx.user')}<input required autoFocus={!over} readOnly={!!over} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} autoComplete="username" /></label>
        <label>{t('f.password')}<input required type="password" autoFocus={!!over} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} autoComplete="current-password" /></label>
        {s.err && <div className="notice err">{s.err}</div>}
        <button className="btn btn-filled" disabled={s.busy}>{s.busy ? t('auth.busy') : t('nav.login')}</button>
      </form>
    </div></div>
  );
}
