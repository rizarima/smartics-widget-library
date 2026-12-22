// Hash router: #/widgets?cat=WTP. The website's own paths are used unchanged after the "#".
import { useSyncExternalStore } from 'react';

const read = () => { const h = location.hash.replace(/^#/, ''); return h.startsWith('/') ? h : '/'; };
let route = read(), tick = 0, snap = { route, tick };
const subs = new Set<() => void>();
const emit = () => { snap = { route, tick }; subs.forEach(f => f()); };
addEventListener('hashchange', () => { if (leaving && !leaving()) { history.replaceState(null, '', '#' + route); return; } route = read(); emit(); });

let leaving: (() => boolean) | null = null;
/** a page with unsaved work can ask before it is left */
export const setLeaveGuard = (f: (() => boolean) | null) => { leaving = f; };

export const navigate = (to: string) => { if (to === route) refresh(); else location.hash = to; };
export const replace = (to: string) => { history.replaceState(null, '', '#' + to); route = to; emit(); };
export const refresh = () => { tick++; emit(); };
export const useRoute = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => snap);
export const pathOf = (r: string) => decodeURI(r.split('?')[0]) || '/';
export const searchOf = (r: string): Record<string, string> => Object.fromEntries(new URLSearchParams(r.split('?')[1] || ''));
export const currentPath = () => pathOf(route);
