import { useEffect } from 'react';
import AuthForm from '../components/AuthForm';
import Icon from '../components/Icon';
import { useLang } from '../components/LangProvider';
import { Failed, useTitle } from '../components/Page';
import ProfileForm from '../components/ProfileForm';
import { Link, navigate, safeNext, useQuery } from '../router';
import { useSession } from '../session';

export function Login() {
  const { t } = useLang();
  const { ready, hasDb, user, error } = useSession();
  const next = safeNext(useQuery().next, '/');
  useTitle(t('nav.login'));
  useEffect(() => { if (user) navigate(next, { replace: true }); }, [user, next]);
  if (error) return <Failed msg={error} />;
  if (!ready || user) return null;
  return (
    <div className="auth"><div className="card">
      <div className="auth-icon"><Icon name="login" size={26} /></div><h1>{t('nav.login')}</h1>
      <p className="muted">{t('auth.loginLead')}</p>
      <AuthForm mode="login" next={next} enabled={hasDb} />
      <p className="small muted" style={{ marginBottom: 0 }}>{t('auth.noAccount')} <Link href={`/daftar-partner?next=${encodeURIComponent(next)}`}>{t('auth.registerLink')}</Link>. {t('auth.memberNote')}</p>
    </div></div>
  );
}

export function Register() {
  const { t } = useLang();
  const { ready, hasDb, error } = useSession();
  const next = safeNext(useQuery().next, '/widgets');
  useTitle(t('nav.register'));
  if (error) return <Failed msg={error} />;
  if (!ready) return null;
  return (
    <div className="auth"><div className="card">
      <div className="auth-icon"><Icon name="person" size={26} /></div><h1>{t('auth.registerTitle')}</h1>
      <p className="muted">{t('auth.registerLead')}</p>
      <AuthForm mode="register" next={next} enabled={hasDb} />
      <p className="small muted" style={{ marginBottom: 0 }}>{t('auth.haveAccount')} <Link href={`/login?next=${encodeURIComponent(next)}`}>{t('nav.login')}</Link></p>
    </div></div>
  );
}

export function Pending() {
  const { t } = useLang();
  const { user } = useSession();
  const ok = !!user?.canDownload;
  useTitle(t('pend.title'));
  return (
    <div className="auth"><div className="card" style={{ textAlign: 'center' }}>
      <div className="auth-icon" style={{ margin: '0 auto 12px' }}><Icon name={ok ? 'check' : 'hourglass'} size={26} /></div>
      <h1>{ok ? t('pend.activeTitle') : t('pend.title')}</h1>
      <p className="muted">{ok ? t('pend.active') : t('pend.thanks', { name: user ? ', ' + user.name : '', phone: user?.phone || t('pend.yourPhone') })}</p>
      <Link href="/widgets" className="btn btn-filled">{t('pend.see')}</Link>
    </div></div>
  );
}

export function Profile() {
  const { t } = useLang();
  const { ready, hasDb, user, error } = useSession();
  useTitle(t('prof.title'));
  const mustLogin = ready && !error && hasDb && !user;
  useEffect(() => { if (mustLogin) navigate('/login?next=/profil', { replace: true }); }, [mustLogin]);
  if (error) return <Failed msg={error} />;
  if (ready && !hasDb) return <div className="auth"><div className="card"><div className="notice err">{t('auth.disabled')}</div></div></div>;
  if (!user) return null;
  return (
    <div className="profile">
      <div className="page-head" style={{ marginBottom: 0 }}><div><h1><Icon name="person" /> {t('prof.title')}</h1><p>{t('prof.lead')}</p></div></div>
      <ProfileForm user={user} />
    </div>
  );
}
