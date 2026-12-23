import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import { isAdminRole } from '@/lib/roles';
import { useData } from './data';

export interface Me { id: string; email: string; name: string; company: string; phone: string; role: string; status: string; avatar: string; canDownload: boolean }
interface Session { ready: boolean; hasDb: boolean; user: Me | null; isAdmin: boolean; error: string }

const Ctx = createContext<Session>(null);
export const useSession = () => useContext(Ctx);

export function SessionProvider({ children }: { children: ReactNode }) {
  const { data, error } = useData('/api/v1/session');
  const user: Me | null = data?.user || null;
  return <Ctx.Provider value={{ ready: !!data || !!error, hasDb: !!data?.hasDb, user, isAdmin: isAdminRole(user?.role), error }}>{children}</Ctx.Provider>;
}
