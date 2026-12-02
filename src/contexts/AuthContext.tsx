import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { getSupabaseClient, isGoogleProviderEnabled } from '../lib/supabase';
import { apiFetch, ApiError } from '../lib/api';
import type { Profile, WorkspaceSettings } from '../types/domain';

interface AuthContextValue {
  authUser: User | null;
  authConfigured: boolean;
  googleEnabled: boolean;
  profile: Profile | null;
  workspace: WorkspaceSettings | null;
  realtimeMode: 'websocket' | 'polling';
  loading: boolean;
  authError: string | null;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (
    email: string,
    password: string,
    fullName: string,
  ) => Promise<{ needsEmailConfirmation: boolean }>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authConfigured, setAuthConfigured] = useState(true);
  const [googleEnabled, setGoogleEnabled] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceSettings | null>(null);
  const [realtimeMode, setRealtimeMode] = useState<'websocket' | 'polling'>('websocket');
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadWorkspaceProfile = useCallback(async () => {
    try {
      const data = await apiFetch<{
        profile: Profile;
        workspace: WorkspaceSettings;
        realtimeMode?: 'websocket' | 'polling';
      }>('/api/me');
      setProfile(data.profile);
      setWorkspace(data.workspace);
      setRealtimeMode(data.realtimeMode === 'polling' ? 'polling' : 'websocket');
      setAuthError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setAuthError(err.message);
        setProfile(null);
        const client = await getSupabaseClient();
        await client?.auth.signOut();
      } else {
        setAuthError(err instanceof Error ? err.message : 'Unable to verify session');
        setProfile(null);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    let subscription: { unsubscribe: () => void } | null = null;

    // Surface any OAuth error returned in query/hash by Supabase
    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search);
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const oauthErr =
        searchParams.get('error_description') || hashParams.get('error_description');
      if (oauthErr) {
        setAuthError(oauthErr);
      }
    }

    (async () => {
      const client = await getSupabaseClient();
      if (!active) return;

      if (!client) {
        setAuthConfigured(false);
        setLoading(false);
        return;
      }
      setAuthConfigured(true);

      const providerEnabled = await isGoogleProviderEnabled();
      if (active && providerEnabled !== null) {
        setGoogleEnabled(providerEnabled);
      }

      const { data } = await client.auth.getSession();
      if (!active) return;

      const initialUser = data.session?.user ?? null;
      setAuthUser(initialUser);
      if (initialUser) {
        await loadWorkspaceProfile();
      }
      if (active) setLoading(false);

      const listener = client.auth.onAuthStateChange(async (_event, session) => {
        if (!active) return;
        const nextUser = session?.user ?? null;
        setAuthUser(nextUser);
        if (nextUser) {
          setLoading(true);
          await loadWorkspaceProfile();
          if (active) setLoading(false);
        } else {
          setProfile(null);
          setWorkspace(null);
          setLoading(false);
        }
      });
      subscription = listener.data.subscription;
    })();

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, [loadWorkspaceProfile]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    const client = await getSupabaseClient();
    if (!client) {
      setAuthConfigured(false);
      setAuthError('Supabase Auth is not configured yet.');
      return;
    }
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) {
      setAuthError(error.message);
    }
  }, []);

  const signUpWithEmail = useCallback(
    async (
      email: string,
      password: string,
      fullName: string,
    ): Promise<{ needsEmailConfirmation: boolean }> => {
      setAuthError(null);
      const client = await getSupabaseClient();
      if (!client) {
        setAuthConfigured(false);
        setAuthError('Supabase Auth is not configured yet.');
        return { needsEmailConfirmation: false };
      }
      const { data, error } = await client.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName.trim() },
          emailRedirectTo: window.location.origin,
        },
      });
      if (error) {
        setAuthError(error.message);
        return { needsEmailConfirmation: false };
      }
      return { needsEmailConfirmation: !data.session };
    },
    [],
  );

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    const client = await getSupabaseClient();
    if (!client) {
      setAuthConfigured(false);
      setAuthError('Supabase Auth is not configured yet.');
      return;
    }

    const enabled = await isGoogleProviderEnabled();
    if (enabled === false) {
      setGoogleEnabled(false);
      setAuthError(
        'Google sign-in is not enabled in your Supabase project yet. Use Email & Password above, or enable Google under Supabase → Authentication → Providers → Google.',
      );
      return;
    }

    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    });
    if (error) {
      setAuthError(error.message);
    }
  }, []);

  const signOut = useCallback(async () => {
    const client = await getSupabaseClient();
    await client?.auth.signOut();
    setProfile(null);
    setWorkspace(null);
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        authUser,
        authConfigured,
        googleEnabled,
        profile,
        workspace,
        realtimeMode,
        loading,
        authError,
        signInWithEmail,
        signUpWithEmail,
        signInWithGoogle,
        signOut,
        refreshProfile: loadWorkspaceProfile,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
