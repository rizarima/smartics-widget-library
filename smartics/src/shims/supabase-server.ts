import { db } from '../db';
import { getMe } from '../session';
export const hasSupabase = true;
export const supabaseServer = () => db;
export const getCurrentUser = async () => getMe();
export const canDownload = u => !!u && u.status === 'approved';
