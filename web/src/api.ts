// Calls that change something, all answered by the Go program as { ok, error?, ... }.
// The login is an HttpOnly cookie, so nothing here handles tokens.
import type { AnyResult } from '@/lib/types';
import { checkImage } from '@/lib/images';

async function send(method: string, url: string, body?: BodyInit, type?: string): Promise<AnyResult> {
  try {
    const res = await fetch(url, { method, body, headers: type ? { 'Content-Type': type } : {} });
    return (await res.json().catch(() => null)) || { ok: false, error: `Server error (${res.status})` };
  } catch (e) {
    return { ok: false, error: e?.message || String(e) };
  }
}
type Args = Record<string, unknown>;
const call = (endpoint: string, body: Args = {}) => send('POST', `/api/v1/${endpoint}`, JSON.stringify(body), 'application/json');
const group = (endpoint: string) => (action: string, args?: Args) => call(endpoint, { action, ...args });
const auth = group('auth'), admin = group('admin'), builds = group('builds'), profile = group('profile');

// ---------- login ----------
export const login = (email: string, password: string) => auth('login', { email, password });
export const register = (f: Args) => auth('register', f);
export const logout = () => auth('logout');
export const changeEmail = (email: string) => auth('email', { email });
export const changePassword = (current: string, password: string) => auth('password', { current, password });

// ---------- pictures: kind is avatar, berita, package or update ----------
export async function uploadImage(kind: string, file: File, opts?: { svg?: boolean }): Promise<string> {
  const c = checkImage(file, opts);
  if (c.error) throw new Error(c.error);
  const r = await send('POST', `/api/v1/upload?kind=${kind}`, file, c.type);
  if (!r.ok) throw new Error(r.error);
  return r.path;
}
export const deleteImage = (path: string) => send('DELETE', `/api/v1/upload?path=${encodeURIComponent(path)}`);

// ---------- admin: users & partners ----------
export const approvePartner = (id: string, origin: string) => admin('approvePartner', { id, origin });
export const setPartnerStatus = (id: string, status: string) => admin('setPartnerStatus', { id, status });
export const setRole = (id: string, role: string) => admin('setRole', { id, role });
export const createUser = (user: Args) => admin('createUser', { user });
export const setUserPassword = (id: string, password: string) => admin('setUserPassword', { id, password });
export const deleteUser = (id: string) => admin('deleteUser', { id });

// ---------- admin: news / packages / updates ----------
export const saveContent = (type: string, item: Args) => admin('saveContent', { type, item });
export const deleteContent = (type: string, id: unknown) => admin('deleteContent', { type, id });
export const importSampleContent = (type: string) => admin('importSampleContent', { type });

// ---------- admin: widgets ----------
export const saveWidget = (widget: Args) => admin('saveWidget', { widget });
export const getWidgetProps = (slug: string) => admin('getWidgetProps', { slug });
export const updateWidgetMeta = (slug: string, patch: Args) => admin('updateWidgetMeta', { slug, patch });
export const deleteWidget = (slug: string) => admin('deleteWidget', { slug });

// ---------- Build Manager / Trace & Verify ----------
export const startBuild = (b: { partnerId: string; packageName?: string; widgetSlugs: string[] }) => builds('start', b);
export const runBuildBatch = (buildId: unknown, batchIndex: number) => builds('batch', { buildId, batchIndex });
export const getBuildDownloadUrl = (buildId: unknown) => builds('downloadUrl', { buildId });
export const rebuildFromHistory = (buildId: unknown) => builds('rebuild', { buildId });
export const traceWatermark = (svg: string) => builds('trace', { svg });

// ---------- own profile ----------
export const updateProfile = (p: Args) => profile('updateProfile', { profile: p });
export const setAvatar = (path: string) => profile('setAvatar', { path });
export const removeAvatar = () => profile('removeAvatar');
export const logAccountChange = (kind: string, newEmail?: string) => profile('logAccountChange', { kind, newEmail });

// ---------- small public calls ----------
export const logLogin = () => call('login-log');
export const notifyPartnerRegistered = () => call('partner-registered');
export const logWidgetRequest = (r: Args) => call('request', r);
