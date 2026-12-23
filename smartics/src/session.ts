// Who is signed in: the SmartICS account plus the person's row in swl_users (role in the library, name, photo).
import { currentSxUser, sxLogout, type SxUser } from './sx';
import { loadConnection } from './connection';
import { DEFS, clean, fileUrl, forget, insertRow, log, now, oneRow, toDb, uid, updateRow, Conflict } from './db';

export interface Me { id: string; email: string; name: string; company: string; phone: string; role: string; status: string; avatar: string | null; avatarPath: string | null; loginName: string; smarticsRole: string; rev: string }
let me: Me | null = null;
export const getMe = () => me;
let account: SxUser | null = null;
/** the SmartICS account, known even while the database is not set up yet */
export const getAccount = () => account;

const U = DEFS.profiles;
/** reads the SmartICS session and the library profile; makes the profile on the first visit */
export async function loadMe(): Promise<Me | null> {
  const sx = account = await currentSxUser();
  if (!sx) return (me = null);
  await loadConnection();
  const key = clean(sx.name.trim().toLowerCase(), 100)!;
  let p = await oneRow('profiles', key);
  if (!p) {
    try {
      await insertRow(U.table, U.pk, toDb(U, { id: key, login_name: sx.name, full_name: sx.name, role: sx.admin ? 'superadmin' : 'member', status: 'approved', created_at: now(), rev: uid() }));
    } catch (e) { if (!(e instanceof Conflict)) throw e; /* a second tab was first */ }
    p = await oneRow('profiles', key);
    forget('list:profiles');
  } else if ((p.role === 'superadmin') !== sx.admin) {
    // superadmin always follows the SmartICS role; it cannot be given inside the library
    p.role = sx.admin ? 'superadmin' : 'member';
    await updateRow(U.table, U.pk, key, p.rev, { role_code: p.role }).then(r => { p!.rev = r; }, () => {});
    forget('list:profiles');
  }
  if (!p) throw new Error('Profil pengguna belum bisa dibuat.');
  me = { id: key, email: p.email || '', name: p.full_name || sx.name, company: p.company || '', phone: p.phone || '', role: p.role, status: p.status, avatar: await fileUrl(p.avatar_path), avatarPath: p.avatar_path || null, loginName: sx.name, smarticsRole: sx.roleName, rev: p.rev };
  noteVisit(me);
  return me;
}

// one row in the login log per person, browser session and day
function noteVisit(u: Me) {
  const mark = `${u.id}|${new Date().toDateString()}`;
  try {
    if (sessionStorage.getItem('swl-visit') === mark) return;
    sessionStorage.setItem('swl-visit', mark);
  } catch { /* no storage: log it anyway */ }
  log('swl_login_log', { user_id: u.id, user_name: u.name, role_code: u.role });
}

export async function signOut() {
  await sxLogout();
  try { sessionStorage.removeItem('swl-visit'); } catch { /* ignore */ }
  me = null; account = null;
}
