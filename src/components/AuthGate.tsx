import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  Compass,
  Loader2,
  Lock,
  Mail,
  Moon,
  Sun,
  User,
} from 'lucide-react';
import type { ThemeMode } from '../App';
import { HERO_BANNER_IMAGE } from '../data/sampleData';
import { auth, googleProvider } from '../lib/firebase';
import { mapAuthErrorMessage } from '../lib/firestoreError';

interface AuthGateProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export function AuthGate({ theme, onToggleTheme }: AuthGateProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [isGoogleBusy, setIsGoogleBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [heroFailed, setHeroFailed] = useState(false);

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setErrorMsg(null);
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    if (mode === 'register') {
      if (!fullName.trim() || fullName.trim().length < 2) {
        setErrorMsg('Enter your name (at least 2 characters).');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
    }

    setIsBusy(true);
    try {
      if (mode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        if (fullName.trim()) {
          await updateProfile(cred.user, { displayName: fullName.trim() });
        }
      } else {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
      }
    } catch (err) {
      setErrorMsg(mapAuthErrorMessage(err));
    } finally {
      setIsBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setIsGoogleBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setErrorMsg(mapAuthErrorMessage(err));
    } finally {
      setIsGoogleBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink transition-colors duration-200">
      {/* Top Bar */}
      <header className="border-b border-line bg-surface/95 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-accent-tint border border-line-accent text-accent-ink flex items-center justify-center shrink-0">
              <Compass className="w-4 h-4 text-accent-ink" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-ink">
              AI Travel Planner
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line-strong bg-surface-subtle hover:bg-surface-hover text-xs font-medium text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-accent" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-accent-ink" />
                <span>Dark</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Auth Grid */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 flex items-center">
        <div className="w-full grid lg:grid-cols-12 gap-8 items-stretch">
          {/* Left Visual / Value Proposition */}
          <section className="lg:col-span-6 relative overflow-hidden rounded-2xl bg-hero border border-line flex flex-col justify-between min-h-[340px]">
            {!heroFailed && (
              <img
                src={HERO_BANNER_IMAGE}
                alt="Scenic mountain highway in India"
                referrerPolicy="no-referrer"
                onError={() => setHeroFailed(true)}
                className="absolute inset-0 w-full h-full object-cover opacity-35"
              />
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#112523] via-[#183331]/80 to-[#183331]/70"
            />
            <div className="relative z-10 p-8 sm:p-10 space-y-4">
              <p className="text-xs font-medium tracking-wide text-[#5EEAD4]">
                Firebase Synced Student Trip Workspace
              </p>
              <h1
                className="font-display text-3xl sm:text-4xl font-bold text-[#E7F2F0] leading-tight"
                style={{ textWrap: 'balance' }}
              >
                Save your group trips, day-wise itineraries, and INR budgets in the cloud.
              </h1>
              <p className="text-sm text-[#BDD1CE] leading-relaxed max-w-md">
                Sign in with your account to access your personal trips across devices. Each trip and itinerary stop is privately scoped to your user ID.
              </p>
            </div>

            <div className="relative z-10 p-8 sm:p-10 pt-0 grid grid-cols-3 gap-4 text-xs text-[#E7F2F0] border-t border-white/10 mt-6 pt-6">
              <div>
                <p className="font-display font-bold text-base text-white">5 Hubs</p>
                <p className="text-[#BDD1CE] mt-0.5">Curated India routes</p>
              </div>
              <div>
                <p className="font-display font-bold text-base text-white">INR Split</p>
                <p className="text-[#BDD1CE] mt-0.5">Live per-student math</p>
              </div>
              <div>
                <p className="font-display font-bold text-base text-white">Cloud Sync</p>
                <p className="text-[#BDD1CE] mt-0.5">Firestore persistence</p>
              </div>
            </div>
          </section>

          {/* Right Auth Form Card */}
          <section className="lg:col-span-6 bg-surface border border-line rounded-2xl p-6 sm:p-8 flex flex-col justify-center space-y-6 shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between gap-4 border-b border-divider pb-4">
              <div>
                <h2 className="font-display text-xl font-bold text-ink">
                  {mode === 'login' ? 'Sign in to your workspace' : 'Create your account'}
                </h2>
                <p className="text-xs text-ink-secondary mt-0.5">
                  {mode === 'login'
                    ? 'Access your saved trips and group budgets.'
                    : 'Start saving trips and itineraries to Cloud Firestore.'}
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-surface-subtle border border-line shrink-0">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    mode === 'login'
                      ? 'bg-accent text-on-accent shadow-[var(--shadow-control)]'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    mode === 'register'
                      ? 'bg-accent text-on-accent shadow-[var(--shadow-control)]'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  Register
                </button>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-xl bg-status-danger-bg border border-[var(--status-danger-border)] text-xs text-status-danger"
              >
                <AlertCircle className="w-4 h-4 text-status-danger shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Google Sign-In */}
            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={isBusy || isGoogleBusy}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-line-strong bg-surface hover:bg-surface-subtle text-sm font-semibold text-ink disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              {isGoogleBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
              )}
              <span>Continue with Google</span>
            </button>

            <div className="relative flex items-center">
              <div className="flex-1 border-t border-divider" />
              <span className="px-3 text-[11px] uppercase tracking-wider text-ink-muted font-medium">
                or with email
              </span>
              <div className="flex-1 border-t border-divider" />
            </div>

            <form onSubmit={(e) => void handleEmailAuth(e)} className="space-y-4" noValidate>
              {mode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-xs font-medium text-ink mb-1.5"
                  >
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g., Aarav Sharma"
                      autoComplete="name"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-input-border bg-input-bg text-sm text-ink placeholder:text-input-placeholder focus:outline-none focus:ring-2 focus:ring-focus"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-ink mb-1.5"
                >
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@college.edu"
                    autoComplete="email"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-input-border bg-input-bg text-sm text-ink placeholder:text-input-placeholder focus:outline-none focus:ring-2 focus:ring-focus"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-ink mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-input-border bg-input-bg text-sm text-ink placeholder:text-input-placeholder focus:outline-none focus:ring-2 focus:ring-focus"
                  />
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-confirm-password"
                    className="block text-xs font-medium text-ink mb-1.5"
                  >
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-confirm-password"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      autoComplete="new-password"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-input-border bg-input-bg text-sm text-ink placeholder:text-input-placeholder focus:outline-none focus:ring-2 focus:ring-focus"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={isBusy || isGoogleBusy}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-accent hover:bg-accent-hover disabled:opacity-60 text-on-accent text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                {isBusy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{mode === 'login' ? 'Signing in...' : 'Creating account...'}</span>
                  </>
                ) : (
                  <>
                    <span>{mode === 'login' ? 'Sign In' : 'Create Account'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
}
