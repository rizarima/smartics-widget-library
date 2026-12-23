import { logout } from '../api';
import { Link, useRouter } from '../router';
import { useSession } from '../session';
import Icon from './Icon';
import { useLang } from './LangProvider';
import LangSwitch from './LangSwitch';
import NavLinks from './NavLinks';

export default function Header() {
  const { ready, user, isAdmin } = useSession();
  const { t } = useLang();
  const router = useRouter();
  const signOut = async () => { await logout(); router.push('/'); router.refresh(); };
  return (
    <header className="appbar">
      <div className="container">
        <Link href="/" className="brand">
          <span className="logo"><Icon name="widgets" size={20} /></span>
          <span>SmartICS<small>Widget Library</small></span>
        </Link>
        <NavLinks admin={isAdmin} />
        <div className="user">
          <LangSwitch />
          {user && (
            <>
              <Link href="/profil" className="me" title={t('nav.profile')}>
                <span className="avatar">{user.avatar ? <img src={user.avatar} alt="" /> : (user.name || '?').trim()[0].toUpperCase()}</span>
                <span className="who"><b>{user.name}</b><span className="muted">{t('role.' + user.role)}{user.role === 'partner' && user.status !== 'approved' ? t('role.pending') : ''}</span></span>
              </Link>
              <button className="btn btn-text btn-icon" title={t('nav.logout')} aria-label={t('nav.logout')} onClick={signOut}><Icon name="logout" /></button>
            </>
          )}
          {ready && !user && (
            <>
              <Link href="/login" className="btn btn-text btn-sm"><Icon name="login" size={18} />{t('nav.login')}</Link>
              <Link href="/daftar-partner" className="btn btn-filled btn-sm">{t('nav.register')}</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
