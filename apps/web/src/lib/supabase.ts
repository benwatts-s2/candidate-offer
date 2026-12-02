import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Null when the app runs without a backend (the offline demo still works). */
export const supabase: SupabaseClient | null = url && anonKey ? createClient(url, anonKey) : null;
export const supabaseUrl = url ?? '';
export const supabaseAnonKey = anonKey ?? '';
export const backendConfigured = Boolean(supabase);
export const CANDIDATE_LINK_DAYS = Number(import.meta.env.VITE_CANDIDATE_LINK_DAYS ?? 60);
