"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readPublicEnv } from "./env";

let client: SupabaseClient | null = null;

// Browser client with the PUBLISHABLE key only. Every table is protected by RLS.
export function getSupabase(): SupabaseClient {
  if (client) return client;
  const env = readPublicEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
  client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return client;
}
