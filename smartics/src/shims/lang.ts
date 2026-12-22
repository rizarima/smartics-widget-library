import { connection } from '../connection';
import { LANG_COOKIE, normLang, translator } from '@/lib/i18n';
export function getLang() {
  const c = new RegExp(`(?:^|;\\s*)${LANG_COOKIE}=([^;]+)`).exec(document.cookie)?.[1];
  if (c) return normLang(c);
  const a = (navigator.language || '').toLowerCase();
  return a.startsWith('vi') ? 'vi' : a.startsWith('en') ? 'en' : 'id';
}
export const getT = () => { const lang = getLang(); return { lang, t: translator(lang) }; };

/** an error as text for the person; the two set-up problems get their own explanation */
export function explain(error: any): string {
  const { t } = getT(), m = String(error?.message || error), db = connection.dbAlias;
  if (m === 'API_USER') return t('cn.apiRefused');
  return m === 'NO_ALIAS' ? t('sx.noAlias', { db }) : m.startsWith('DB_NOT_READY') ? t('sx.dbNotReady', { db }) : m;
}
