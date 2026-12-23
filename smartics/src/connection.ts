// The database connection, set up like SmartEAM does it: hosting\private\<folder>\config.js, which SmartICS only serves
// to signed-in browsers. It names the database alias and, when a server needs it, an API account. Nothing is kept in the browser.
import { DATA_BASE, DEFAULT_ALIAS } from './config';

export interface Connection { dbAlias: string; apiUser: string; apiPass: string }
export const CONFIG_URL = DATA_BASE.replace(/data\/?$/, '') + 'config.js';
/** the folder on the server where the file goes */
export const CONFIG_PATH = 'hosting' + CONFIG_URL.replace(/\//g, '\\');

const none = (): Connection => ({ dbAlias: DEFAULT_ALIAS, apiUser: '', apiPass: '' });
export let connection = none();
/** why the file on the server could not be used ('' = fine, or there is no file) */
export let connectionError = '';

// base64 only keeps the password from being read at a glance, it is not encryption
const hide = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const show = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s), x => x.charCodeAt(0)));

export async function loadConnection(): Promise<void> {
  connection = none(); connectionError = '';
  let text = '';
  try {
    const r = await fetch(CONFIG_URL + '?t=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' });
    if (!r.ok) return;
    text = await r.text();
  } catch { return; }
  const m = /window\.SWL_PRIVATE\s*=\s*(\{[\s\S]*?\})\s*;/.exec(text);
  try {
    const j = JSON.parse(m![1]);
    connection = { dbAlias: String(j.dbAlias || DEFAULT_ALIAS).trim(), apiUser: String(j.apiUser || ''), apiPass: j.apiPass ? show(j.apiPass) : '' };
  } catch { connectionError = CONFIG_PATH; }
}

export const configFile = (c: Connection) => `// Koneksi Widget Library di server SmartICS ini. Salin ke ${CONFIG_PATH}
// SmartICS hanya memberikan file ini ke browser yang sudah login. apiPass hanya disamarkan, bukan dienkripsi.
window.SWL_PRIVATE = ${JSON.stringify({ dbAlias: c.dbAlias.trim(), apiUser: c.apiUser.trim(), apiPass: c.apiPass ? hide(c.apiPass) : '' }, null, 2)};
`;
