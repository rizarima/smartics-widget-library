'use client';
// Browser-side client for the Go backend (/api/v1). The function names and answers match the old
// Next.js server actions, so the components only changed their import.
import { supabaseBrowser } from './supabase-browser';
import type { AnyResult } from './types';

async function authHeader(): Promise<Record<string, string>> {
  try {
    const db = supabaseBrowser();
    const { data } = (await db?.auth.getSession()) || { data: null };
    const tok = data?.session?.access_token;
    return tok ? { Authorization: `Bearer ${tok}` } : {};
  } catch { return {}; }
}

export async function callApi(endpoint: string, action: string | null, args: Record<string, unknown> = {}): Promise<AnyResult> {
  try {
    const res = await fetch(`/api/v1/${endpoint}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(await authHeader()) },
      body: JSON.stringify(action ? { action, ...args } : args),
    });
    const j = await res.json().catch(() => null);
    if (!j) return { ok: false, error: `Server error (${res.status})` };
    return j;
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) };
  }
}

const admin = (action: string, args?: Record<string, unknown>) => callApi('admin', action, args);
const builds = (action: string, args?: Record<string, unknown>) => callApi('builds', action, args);
const profile = (action: string, args?: Record<string, unknown>) => callApi('profile', action, args);

// ---------- admin: users & partners ----------
export const approvePartner = (id: string, origin: string) => admin('approvePartner', { id, origin });
export const setPartnerStatus = (id: string, status: string) => admin('setPartnerStatus', { id, status });
export const setRole = (id: string, role: string) => admin('setRole', { id, role });
export const createUser = (user: Record<string, unknown>) => admin('createUser', { user });
export const setUserPassword = (id: string, password: string) => admin('setUserPassword', { id, password });
export const deleteUser = (id: string) => admin('deleteUser', { id });

// ---------- admin: news / packages / updates ----------
export const saveContent = (type: string, item: Record<string, unknown>) => admin('saveContent', { type, item });
export const deleteContent = (type: string, id: unknown) => admin('deleteContent', { type, id });
export const importSampleContent = (type: string) => admin('importSampleContent', { type });

// ---------- admin: widgets ----------
export const saveWidget = (widget: Record<string, unknown>) => admin('saveWidget', { widget });
export const getWidgetProps = (slug: string) => admin('getWidgetProps', { slug });
export const updateWidgetMeta = (slug: string, patch: Record<string, unknown>) => admin('updateWidgetMeta', { slug, patch });
export const deleteWidget = (slug: string) => admin('deleteWidget', { slug });

// ---------- Build Manager / Trace & Verify ----------
export const startBuild = (b: { partnerId: string; packageName?: string; widgetSlugs: string[] }) => builds('start', b);
export const runBuildBatch = (buildId: unknown, batchIndex: number) => builds('batch', { buildId, batchIndex });
export const getBuildDownloadUrl = (buildId: unknown) => builds('downloadUrl', { buildId });
export const getBuildStatus = (buildId: unknown) => builds('status', { buildId });
export const rebuildFromHistory = (buildId: unknown) => builds('rebuild', { buildId });
export const traceWatermark = (svg: string) => builds('trace', { svg });

// ---------- own profile ----------
export const updateProfile = (p: Record<string, unknown>) => profile('updateProfile', { profile: p });
export const setAvatar = (path: string) => profile('setAvatar', { path });
export const removeAvatar = () => profile('removeAvatar');
export const logAccountChange = (kind: string, newEmail?: string) => profile('logAccountChange', { kind, newEmail });

// ---------- small public calls ----------
export const logLogin = () => callApi('login-log', null);
export const notifyPartnerRegistered = () => callApi('partner-registered', null);
export const logWidgetRequest = (r: Record<string, unknown>) => callApi('request', null, r);
