// React 18.3 has no async transitions (Next.js brings its own React that does): "busy" would switch off
// before the save is done, and a second click would save twice. This version waits, and ignores a second start.
import { useCallback, useRef, useState } from 'react-original';
export { Component, createContext, memo, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react-original';
export { default } from 'react-original';

export function useTransition(): [boolean, (fn: () => any) => void] {
  const [busy, setBusy] = useState(false);
  const on = useRef(false);
  const start = useCallback((fn: () => any) => {
    if (on.current) return;
    on.current = true; setBusy(true);
    // fn starts at once, like in React: it may still read the event (a select shows its old value again after a render)
    (async () => fn())().catch(e => console.error(e)).finally(() => { on.current = false; setBusy(false); });
  }, []);
  return [busy, start];
}
