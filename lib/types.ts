// shared types for the website (frontend) and the data coming back from the Go backend / Supabase

export type Lang = 'id' | 'en' | 'vi';
export type Vars = Record<string, string | number>;
export type T = (key: string, vars?: Vars) => string;

export type Role = 'superadmin' | 'admin' | 'member' | 'partner';
export type Status = 'pending' | 'approved' | 'rejected';

export interface Profile {
  id: string;
  email?: string | null;
  full_name?: string | null;
  company?: string | null;
  phone?: string | null;
  role: Role;
  status?: Status;
  avatar_url?: string | null;
  created_at?: string;
  approved_at?: string | null;
  partner_unique_id?: string | null;
  [k: string]: any;
}

export interface WidgetProperty {
  name: string;
  type?: string;
  label?: string;
  desc?: string;
  default?: unknown;
  [k: string]: any;
}

export interface Widget {
  slug: string;
  name: string;
  kind?: string;
  categories: string[];
  template?: string;
  description?: string;
  properties?: WidgetProperty[];
  thumb?: string;
  hidden?: boolean;
  source?: string;
  uploaded_by?: string | null;
  uploaded_by_name?: string | null;
  updated_by_name?: string | null;
  [k: string]: any;
}

// every server action / backend call answers { ok, error?, ...data }
export type ActionResult<D = Record<string, any>> = ({ ok: true; error?: undefined } & D) | ({ ok: false; error: string } & Partial<D>);
export type AnyResult = { ok: boolean; error?: string; [k: string]: any };
