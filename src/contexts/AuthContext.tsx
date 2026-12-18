import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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

/** Safety net: never leave the full-screen loader up indefinitely. */
const AUTH_BOOTSTRAP_TIMEOUT_MS = 12_000;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authConfigured, setAuthConfigured] = useState(true);
  const [googleEnabled, setGoogleEnabled] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceSettings | null>(null);
  const [realtimeMode, setRealtimeMode] = useState<'websocket' | 'polling'>('websocket');
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadedUserIdRef = useRef<string | null>(null);
  const bootstrapDoneRef = useRef(false);

  const finishBootstrap = useCallback(() => {
    if (bootstrapDoneRef.current) return;
    bootstrapDoneRef.current = true;
    setLoading(false);
  }, []);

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
      loadedUserIdRef.current = null;
      setProfile(null);
      setWorkspace(null);

      if (err instanceof ApiError && err.status === 403) {
        setAuthError(err.message);
        const client = await getSupabaseClient();
        setTimeout(() => {
          void client?.auth.signOut();
        }, 0);
      } else {
        setAuthError(err instanceof Error ? err.message : 'Unable to verify session');
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    let subscription: { unsubscribe: () => void } | null = null;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search);
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const oauthErr = searchParams.get('error_description') || hashParams.get('error_description');

      if (oauthErr) {
        setAuthError(oauthErr);
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    }

    // Hard timeout so a hung Supabase/network path cannot leave the UI on "Loading SM3 Flow...".
    timeoutId = setTimeout(() => {
      if (!active) return;
      if (!bootstrapDoneRef.current) {
        console.warn('[auth] Bootstrap timed out; clearing loading state');
        finishBootstrap();
      }
    }, AUTH_BOOTSTRAP_TIMEOUT_MS);

    (async () => {
      const client = await getSupabaseClient();
      if (!active) return;

      if (!client) {
        setAuthConfigured(false);
        finishBootstrap();
        return;
      }

      setAuthConfigured(true);

      try {
        const providerEnabled = await isGoogleProviderEnabled();
        if (active && providerEnabled !== null) {
          setGoogleEnabled(providerEnabled);
        }
      } catch {
        // Non-fatal; Google button can still be attempted.
      }

      const applySession = async (event: string, session: { user: User } | null) => {
        if (!active) return;

        const nextUser = session?.user ?? null;

        // Token refresh for the already-loaded user: update user object only, no reload.
        if (event === 'TOKEN_REFRESHED' && nextUser && nextUser.id === loadedUserIdRef.current) {
          setAuthUser(nextUser);
          return;
        }

        // No authenticated user: show sign-in. Must clear loading for INITIAL_SESSION
        // as well as SIGNED_OUT — otherwise first visit hangs on "Loading SM3 Flow...".
        if (!nextUser) {
          loadedUserIdRef.current = null;
          setAuthUser(null);
          setProfile(null);
          setWorkspace(null);
          finishBootstrap();
          return;
        }

        setAuthUser(nextUser);

        const isNewUser = nextUser.id !== loadedUserIdRef.current;

        // Same user already in workspace (e.g. tab focus / redundant SIGNED_IN): do nothing.
        if (!isNewUser && event !== 'INITIAL_SESSION') {
          if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
            return;
          }
        }

        // Full-screen loader only for a genuine new sign-in / first bootstrap with a session.
        if (isNewUser && event !== 'TOKEN_REFRESHED') {
          setLoading(true);
          bootstrapDoneRef.current = false;
        }

        await loadWorkspaceProfile();
        if (active) {
          loadedUserIdRef.current = nextUser.id;
          finishBootstrap();
        }
      };

      // Explicit getSession so bootstrap does not depend solely on onAuthStateChange timing.
      try {
        const { data } = await client.auth.getSession();
        if (active) {
          await applySession('INITIAL_SESSION', data.session);
        }
      } catch (err) {
        console.warn('[auth] getSession failed', err);
        if (active) finishBootstrap();
      }

      const listener = client.auth.onAuthStateChange((event, session) => {
        if (!active) return;
        // Defer out of the Supabase callback (recommended by Supabase docs).
        setTimeout(() => {
          void applySession(event, session);
        }, 0);
      });

      subscription = listener.data.subscription;
    })().catch((err) => {
      console.warn('[auth] bootstrap failed', err);
      if (active) {
        setAuthConfigured(false);
        finishBootstrap();
      }
    });

    return () => {
      active = false;
      if (timeoutId) clearTimeout(timeoutId);
      subscription?.unsubscribe();
    };
  }, [loadWorkspaceProfile, finishBootstrap]);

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
    loadedUserIdRef.current = null;
    setProfile(null);
    setWorkspace(null);
    setLoading(false);
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const value = useMemo(
    () => ({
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
    }),
    [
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
      loadWorkspaceProfile,
      clearAuthError,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
