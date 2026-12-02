import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut as fbSignOut, type User } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { apiFetch, ApiError } from '../lib/api';
import type { Profile, WorkspaceSettings } from '../types/domain';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: Profile | null;
  workspace: WorkspaceSettings | null;
  realtimeMode: 'websocket' | 'polling';
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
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
        await fbSignOut(auth);
      } else {
        setAuthError(err instanceof Error ? err.message : 'Unable to verify session');
        setProfile(null);
      }
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        setLoading(true);
        await loadWorkspaceProfile();
        setLoading(false);
      } else {
        setProfile(null);
        setWorkspace(null);
        setLoading(false);
      }
    });
    return () => unsubscribe();
  }, [loadWorkspaceProfile]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled or failed';
      setAuthError(msg);
    }
  }, []);

  const signOut = useCallback(async () => {
    await fbSignOut(auth);
    setProfile(null);
    setWorkspace(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        workspace,
        realtimeMode,
        loading,
        authError,
        signInWithGoogle,
        signOut,
        refreshProfile: loadWorkspaceProfile,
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
