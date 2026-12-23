// Reads data for a page from the Go API and loads it again when something was changed.
import { useEffect, useState, useSyncExternalStore } from 'react';

let version = 0;
const listeners = new Set<() => void>();
export function refreshData() { version++; listeners.forEach(f => f()); }
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

export interface Loaded { data: any; error: string; status: number }
const EMPTY: Loaded = { data: null, error: '', status: 0 };

// while a new address or a refresh is loading, the previous answer stays on screen
export function useData(url: string): Loaded {
  const v = useSyncExternalStore(subscribe, () => version);
  const [state, setState] = useState<Loaded>(EMPTY);
  useEffect(() => {
    const ctl = new AbortController();
    (async () => {
      try {
        const res = await fetch(url, { signal: ctl.signal });
        const j = await res.json().catch(() => null);
        if (ctl.signal.aborted) return;
        if (res.ok && j) setState({ data: j, error: '', status: res.status });
        else setState({ data: null, error: j?.error || `HTTP ${res.status}`, status: res.status });
      } catch (e) {
        if (!ctl.signal.aborted) setState({ data: null, error: e.message, status: 0 });
      }
    })();
    return () => ctl.abort();
  }, [url, v]);
  return state;
}
