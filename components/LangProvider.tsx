'use client';
import { createContext, useContext, useMemo } from 'react';
import { translator } from '@/lib/i18n';
import type { ReactNode } from 'react';
import type { T } from '@/lib/types';

const Ctx = createContext<{ lang: string; t: T }>({ lang: 'id', t: translator('id') });
export function LangProvider({ lang, children }: { lang: string; children: ReactNode }) {
  const v = useMemo(() => ({ lang, t: translator(lang) }), [lang]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}
export const useLang = () => useContext(Ctx);
