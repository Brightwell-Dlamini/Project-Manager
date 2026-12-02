import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  LockKeyhole,
  Mail,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { Button, Input } from '../ui/Primitives';
import { SM3Logo } from '../ui/SM3Logo';
import { PWAInstallButton } from '../pwa/PWAInstallButton';

export function SignInScreen({
  darkMode,
  onToggleTheme,
}: {
  darkMode: boolean;
  onToggleTheme: () => void;
}) {
  const {
    authUser,
    authConfigured,
    googleEnabled,
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    refreshProfile,
    signOut,
    authError,
    clearAuthError,
    loading,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await refreshProfile();
    } finally {
      setRetrying(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setSubmitting(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(email.trim(), password);
      } else {
        const res = await signUpWithEmail(email.trim(), password, fullName);
        if (res.needsEmailConfirmation) {
          setNotice(
            'Account created. Check your inbox to confirm your email address, then sign in.',
          );
          setMode('signin');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen sm3-canvas flex flex-col justify-center items-center px-4 sm:px-6 py-10 relative">
      <button
        type="button"
        onClick={onToggleTheme}
        aria-label="Toggle color theme"
        className="absolute top-4 right-4 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] text-slate-600 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-slate-800 cursor-pointer"
      >
        {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="sm3-card w-full max-w-md rounded-2xl border border-stone-200/90 dark:border-slate-800 bg-white dark:bg-[#11161F] p-6 sm:p-8"
      >
        <SM3Logo size="lg" />

        <p className="mt-6 text-xs font-medium uppercase tracking-[0.1em] text-[#9E721F] dark:text-[#E0B153]">
          Company Workspace · Supabase Auth
        </p>
        <h1 className="mt-1.5 font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
          {mode === 'signin' ? 'Sign in to SM3 Flow' : 'Create your SM3 Flow account'}
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          Intelligent project tracking, live Kanban boards, and milestone execution for authorized
          SM3 Creative Entity team members.
        </p>

        {!authConfigured && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200 space-y-1.5"
          >
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>Supabase Auth configuration required</span>
            </div>
            <p className="leading-relaxed">
              Add <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
              <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> (or{' '}
              <code className="font-mono">SUPABASE_URL</code> and{' '}
              <code className="font-mono">SUPABASE_ANON_KEY</code>) in your environment settings.
            </p>
          </div>
        )}

        {authError && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            {authError}
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
          >
            {notice}
          </div>
        )}

        <div className="mt-6 space-y-4">
          {authUser && authError ? (
            <div className="space-y-2.5">
              <Button
                type="button"
                onClick={() => void handleRetry()}
                disabled={loading || retrying}
                className="w-full justify-center"
              >
                <RefreshCw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} />
                {retrying ? 'Reconnecting workspace...' : 'Retry workspace connection'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => void signOut()}
                className="w-full justify-center"
              >
                Sign out and switch account
              </Button>
            </div>
          ) : (
            <>
              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
                {mode === 'signup' && (
                  <div>
                    <label
                      htmlFor="sm3-fullname"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Full name
                    </label>
                    <Input
                      id="sm3-fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Jane Doe"
                      autoComplete="name"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="sm3-email"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Work email
                  </label>
                  <Input
                    id="sm3-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    autoComplete="email"
                  />
                </div>

                <div>
                  <label
                    htmlFor="sm3-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Password
                  </label>
                  <Input
                    id="sm3-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  />
                </div>

                <Button
                  type="submit"
                  disabled={loading || submitting || !authConfigured}
                  className="w-full justify-center"
                >
                  <Mail className="h-4 w-4" />
                  {submitting
                    ? mode === 'signin'
                      ? 'Signing in...'
                      : 'Creating account...'
                    : mode === 'signin'
                      ? 'Sign in with Email'
                      : 'Create Account'}
                </Button>
              </form>

              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>
                  {mode === 'signin' ? 'New team member?' : 'Already have an account?'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    clearAuthError();
                    setNotice(null);
                    setMode((m) => (m === 'signin' ? 'signup' : 'signin'));
                  }}
                  className="font-semibold text-[#9E721F] dark:text-[#E0B153] hover:underline cursor-pointer"
                >
                  {mode === 'signin' ? 'Create account' : 'Sign in instead'}
                </button>
              </div>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-stone-200/90 dark:border-slate-800" />
                <span className="mx-3 shrink text-[11px] uppercase tracking-wider text-slate-400">
                  or
                </span>
                <div className="flex-grow border-t border-stone-200/90 dark:border-slate-800" />
              </div>

              <Button
                type="button"
                variant="secondary"
                onClick={() => void signInWithGoogle()}
                disabled={loading || !authConfigured}
                className="w-full justify-center"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                {loading
                  ? 'Verifying session...'
                  : googleEnabled
                    ? 'Continue with Google'
                    : 'Continue with Google (enable in Supabase)'}
              </Button>
            </>
          )}

          <PWAInstallButton />
        </div>

        <div className="mt-6 pt-5 border-t border-stone-200/80 dark:border-slate-800 space-y-2.5 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#C59436] shrink-0" />
            <span>AI executive briefs, smart task planning, and real-time board sync</span>
          </div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-slate-400 shrink-0" />
            <span>Role-based access control across Admin, Manager, and Member tiers</span>
          </div>
          <div className="flex items-center gap-2">
            <LockKeyhole className="h-4 w-4 text-slate-400 shrink-0" />
            <span>First workspace user is provisioned as Administrator automatically</span>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
