import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { LANG_COOKIE, normLang, translator } from '@/lib/i18n';
import type { T } from '@/lib/types';

// the visitor's earlier choice first, then the browser language (vi / en), else Indonesian
function firstLang(): string {
  const c = document.cookie.split('; ').find(x => x.startsWith(LANG_COOKIE + '='));
  if (c) return normLang(c.slice(LANG_COOKIE.length + 1));
  const b = navigator.language.slice(0, 2).toLowerCase();
  return b === 'vi' || b === 'en' ? b : 'id';
}

const Ctx = createContext<{ lang: string; t: T; setLang: (l: string) => void }>(null);
export const useLang = () => useContext(Ctx);

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, set] = useState(firstLang);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const v = useMemo(() => ({
    lang, t: translator(lang),
    setLang: (l: string) => { document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`; set(l); },
  }), [lang]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}
