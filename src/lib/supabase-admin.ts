import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let serverAuthClient: SupabaseClient | null = null;
let cachedConfigKey = '';

export class SupabaseAuthConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SupabaseAuthConfigError';
  }
}

export function getPublicSupabaseAuthConfig(): { url: string; anonKey: string } {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  return { url, anonKey };
}

function getServerSupabaseClient(): SupabaseClient {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (!url || !key) {
    throw new SupabaseAuthConfigError(
      'Supabase Auth is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY (plus VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY) in environment variables.',
    );
  }

  const nextConfigKey = `${url}::${key}`;
  if (!serverAuthClient || cachedConfigKey !== nextConfigKey) {
    serverAuthClient = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedConfigKey = nextConfigKey;
  }
  return serverAuthClient;
}

export interface VerifiedSupabaseUser {
  uid: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
}

export async function verifySupabaseAccessToken(token: string): Promise<VerifiedSupabaseUser> {
  const client = getServerSupabaseClient();
  const { data, error } = await client.auth.getUser(token);

  if (error || !data.user) {
    throw new Error(error?.message || 'Invalid or expired Supabase session token');
  }

  const email = data.user.email?.trim() ?? '';
  const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
  const rawName =
    (typeof meta.full_name === 'string' && meta.full_name) ||
    (typeof meta.name === 'string' && meta.name) ||
    '';
  const rawAvatar =
    (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
    (typeof meta.picture === 'string' && meta.picture) ||
    null;

  return {
    uid: data.user.id,
    email,
    fullName: rawName,
    avatarUrl: rawAvatar,
  };
}
