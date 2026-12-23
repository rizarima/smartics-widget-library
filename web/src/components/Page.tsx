import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { SITE_NAME } from '@/lib/site';
import { useData } from '../data';
import { Link, useRouter } from '../router';
import { useLang } from './LangProvider';

export function useTitle(title?: string) {
  useEffect(() => { document.title = title ? `${title} · ${SITE_NAME}` : SITE_NAME; }, [title]);
}

export function NotFound() {
  const { t } = useLang();
  useTitle(t('notfound.title'));
  return <div className="card"><h1>{t('notfound.title')}</h1><p><Link href="/widgets">{t('notfound.back')}</Link></p></div>;
}

export function Failed({ msg }: { msg: string }) {
  const { t } = useLang();
  const router = useRouter();
  return <div className="notice err" style={{ alignItems: 'center' }}><span style={{ flex: 1 }}>{t('app.error', { msg })}</span><button className="btn btn-sm" onClick={router.refresh}>{t('app.retry')}</button></div>;
}

// loads the data a page needs and shows the page once it is there
export function Load({ url, children }: { url: string; children: (data: any) => ReactNode }) {
  const { t } = useLang();
  const { data, error, status } = useData(url);
  if (status === 404) return <NotFound />;
  if (error) return <Failed msg={error} />;
  if (!data) return <p className="muted" role="status">{t('app.loading')}</p>;
  return children(data);
}
