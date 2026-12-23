// Page addresses without a full reload: a small router on the browser's own History API.
import { useSyncExternalStore } from 'react';
import type { AnchorHTMLAttributes, FormHTMLAttributes, MouseEvent, SubmitEvent } from 'react';
import { refreshData } from './data';

const listeners = new Set<() => void>();
const notify = () => listeners.forEach(f => f());
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
window.addEventListener('popstate', notify);

export function navigate(href: string, { replace = false } = {}) {
  if (replace) history.replaceState(null, '', href);
  else history.pushState(null, '', href);
  window.scrollTo(0, 0);
  notify();
}

export const usePath = () => useSyncExternalStore(subscribe, () => location.pathname);
export function useQuery(): Record<string, string> {
  const s = useSyncExternalStore(subscribe, () => location.search);
  return Object.fromEntries(new URLSearchParams(s));
}

// push: go to a page; refresh: load the data on screen again after a change
const router = { push: (href: string) => navigate(href), refresh: refreshData };
export const useRouter = () => router;

export function Link({ href, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || rest.target) return;
    e.preventDefault();
    navigate(href);
  };
  return <a href={href} onClick={click} {...rest} />;
}

// a search form: its fields become the address' query, empty ones are left out
export function SearchForm({ action, ...rest }: Omit<FormHTMLAttributes<HTMLFormElement>, 'action'> & { action: string }) {
  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = new URLSearchParams();
    new FormData(e.currentTarget).forEach((v, k) => { if (String(v).trim()) q.set(k, String(v).trim()); });
    navigate(action + (q.size ? '?' + q : ''));
  };
  return <form action={action} onSubmit={submit} {...rest} />;
}

// only addresses on this site may follow a login
export const safeNext = (next: string | undefined, fallback: string) => (next && /^\/(?![/\\])/.test(next) ? next : fallback);
