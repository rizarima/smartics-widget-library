// the rev of every row as the open page showed it, to notice that somebody else saved in between
const seen = new Map<string, string>();
export const setSeen = (kind: string, rows: string[][]) => { for (const k of [...seen.keys()]) if (k.startsWith(kind + ':')) seen.delete(k); for (const [id, rev] of rows) seen.set(kind + ':' + id, rev); };
export const seenRev = (kind: string, id: string) => seen.get(kind + ':' + id);
export const noteRev = (kind: string, id: string, rev: string | null) => { if (rev) seen.set(kind + ':' + id, rev); else seen.delete(kind + ':' + id); };
