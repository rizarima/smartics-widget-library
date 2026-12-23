import { LANGS } from '@/lib/i18n';
import { useLang } from './LangProvider';

export default function LangSwitch() {
  const { lang, t, setLang } = useLang();
  return (
    <div className="lang seg" role="group" aria-label={t('nav.language')}>
      {LANGS.map(([k, short, name]) => <button key={k} className={lang === k ? 'on' : ''} title={name} aria-pressed={lang === k} onClick={() => setLang(k)}>{short}</button>)}
    </div>
  );
}
