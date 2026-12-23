import { useRouter } from '../router';
import { useState } from 'react';
import { useLang } from './LangProvider';
import { login, logLogin, notifyPartnerRegistered, register } from '../api';

const KNOWN = ['Invalid login credentials', 'User already registered', 'Email not confirmed', 'email rate limit exceeded'];

export default function AuthForm({ mode, next, enabled }) {
  const router = useRouter();
  const { t } = useLang();
  const [f, setF] = useState({ full_name: '', company: '', phone: '', email: '', password: '' });
  const [state, setState] = useState({ busy: false, err: '', ok: '' });
  const set = k => e => setF({ ...f, [k]: e.target.value });

  if (!enabled) return <div className="notice err">{t('auth.disabled')}</div>;

  const submit = async e => {
    e.preventDefault();
    setState({ busy: true, err: '', ok: '' });
    const res = mode === 'login' ? await login(f.email, f.password) : await register({ ...f, next });
    if (!res.ok) return setState({ busy: false, err: KNOWN.includes(res.error) ? t('auth.err.' + res.error) : res.error, ok: '' });
    if (mode === 'register') {
      if (!res.signedIn) return setState({ busy: false, err: '', ok: t('auth.checkEmail') });
      notifyPartnerRegistered();
      router.push('/menunggu');
      router.refresh();
      return;
    }
    logLogin();
    router.refresh(); // the login page moves on once the session has loaded
  };

  return (
    <form className="form" onSubmit={submit}>
      {mode === 'register' && (
        <>
          <label>{t('f.fullName')}<input required value={f.full_name} onChange={set('full_name')} /></label>
          <label>{t('f.company')}<input required value={f.company} onChange={set('company')} placeholder={t('f.companyPh')} /></label>
          <label>{t('f.phone')}<span>{t('f.phoneHint')}</span><input required inputMode="tel" pattern="[0-9+ \-]{9,16}" value={f.phone} onChange={set('phone')} placeholder={t('f.phonePh')} /></label>
        </>
      )}
      <label>{t('f.email')}<input required type="email" value={f.email} onChange={set('email')} autoComplete="email" /></label>
      <label>{t('f.password')}{mode === 'register' && <span>{t('f.passwordHint')}</span>}<input required type="password" minLength={6} value={f.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
      {state.err && <div className="notice err">{state.err}</div>}
      {state.ok && <div className="notice ok">{state.ok}</div>}
      <button className="btn btn-filled" disabled={state.busy}>{state.busy ? t('auth.busy') : mode === 'login' ? t('nav.login') : t('auth.submitRegister')}</button>
    </form>
  );
}
