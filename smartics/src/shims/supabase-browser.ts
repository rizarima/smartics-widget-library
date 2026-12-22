import { saveFile } from '../db';
import { getMe } from '../session';
export const hasSupabase = true;
// only what the content form and the profile page use: store an uploaded picture
const bucket = {
  upload: async (path: string, file: File) => {
    try { await saveFile(path, file, getMe()?.id || '', path.startsWith('avatar/') ? 256 : 1000); return { error: null }; } catch (e: any) { return { error: e }; }
  },
  remove: async () => ({ error: null }),   // unused pictures stay in swl_files, nothing is ever deleted there
};
export const supabaseBrowser = () => ({ storage: { from: () => bucket } }) as any;
