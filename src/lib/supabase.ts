import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;
let cachedConfig: { url: string; anonKey: string } | null = null;
let clientPromise: Promise<SupabaseClient | null> | null = null;

function buildClient(url: string, anonKey: string): SupabaseClient {
  cachedConfig = { url, anonKey };
  return createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}

export function getCachedSupabaseClient(): SupabaseClient | null {
  if (cachedClient) return cachedClient;

  const envUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
  const envAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

  if (envUrl && envAnonKey) {
    cachedClient = buildClient(envUrl, envAnonKey);
    return cachedClient;
  }

  return null;
}

export async function getSupabaseClient(): Promise<SupabaseClient | null> {
  const existing = getCachedSupabaseClient();
  if (existing) return existing;

  if (!clientPromise) {
    clientPromise = (async () => {
      try {
        const res = await fetch('/api/auth/config');
        if (!res.ok) return null;
        const data = (await res.json()) as {
          configured?: boolean;
          url?: string;
          anonKey?: string;
        };
        if (data.configured && data.url && data.anonKey) {
          cachedClient = buildClient(data.url, data.anonKey);
          return cachedClient;
        }
        return null;
      } catch {
        return null;
      }
    })();
  }

  const resolved = await clientPromise;
  if (!resolved) {
    clientPromise = null;
  }
  return resolved;
}

export async function getSupabaseAccessToken(): Promise<string | null> {
  const client = await getSupabaseClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function isGoogleProviderEnabled(): Promise<boolean | null> {
  await getSupabaseClient();
  if (!cachedConfig) return null;

  try {
    const res = await fetch(`${cachedConfig.url}/auth/v1/settings`, {
      headers: { apikey: cachedConfig.anonKey },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { external?: Record<string, boolean> };
    if (typeof data?.external?.google === 'boolean') {
      return data.external.google;
    }
    return null;
  } catch {
    return null;
  }
}
