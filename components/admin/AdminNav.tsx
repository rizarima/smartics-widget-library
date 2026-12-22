'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Icon from '../Icon';
import { useLang } from '../LangProvider';

const ITEMS = [
  ['/admin', 'a.nav.home', 'dashboard'], ['/admin/analytics', 'a.nav.analytics', 'eye'], ['/admin/partner', 'a.nav.users', 'person'], ['/admin/widget', 'a.nav.widgets', 'widgets'],
  ['/admin/konten/berita', 'a.nav.news', 'news'], ['/admin/konten/package', 'a.nav.packages', 'package'], ['/admin/konten/update', 'a.nav.updates', 'update'], ['/admin/request', 'a.nav.requests', 'chat'],
  ['/admin/build', 'a.nav.build', 'lock'], ['/admin/trace', 'a.nav.trace', 'search'],
  ['/admin/audit', 'a.nav.audit', 'audit'],
];
if (process.env.NEXT_PUBLIC_SMARTICS) ITEMS.push(['/admin/koneksi', 'cn.nav', 'update']); // only in the version hosted inside SmartICS (smartics/)

export default function AdminNav({ pending }) {
  const path = usePathname();
  const { t } = useLang();
  return (
    <nav className="side">
      {ITEMS.map(([href, label, icon]) => (
        <Link key={href} href={href} className={(href === '/admin' ? path === href : path.startsWith(href)) ? 'on' : ''}>
          <Icon name={icon} size={18} />{t(label)}{href === '/admin/partner' && pending > 0 && <span className="count">{pending}</span>}
        </Link>
      ))}
    </nav>
  );
}
