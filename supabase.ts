// Supabase client. The anon key is meant to be public; Row-Level Security
// protects the data. Env vars override the new project if they are set.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const FALLBACK_URL = "https://thcorbmxxnverahxtvox.supabase.co";
// Public client key for the connected chat project. Never put a service-role
// or secret key in this browser bundle. Keep RLS policies as the real boundary.
const FALLBACK_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRoY29yYm14eG52ZXJhaHh0dm94Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU0NDg3NjYsImV4cCI6MjExMTAyNDc2Nn0.ZiNklaTrP85nFNxYzJ-FHKDkQQkHLU1mtSxBYG7swcA";

export const SUPABASE_URL = (
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || FALLBACK_URL
).replace(/\/+$/, "");

export const SUPABASE_ANON_KEY =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || FALLBACK_ANON_KEY;

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  realtime: { params: { eventsPerSecond: 10 } },
});
