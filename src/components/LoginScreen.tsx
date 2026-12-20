import React, { useState } from 'react';
import {
  AlertCircle,
  Clock,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { ThemeMode } from '../hooks/useTheme';
import {
  authenticateOwner,
  DEMO_CREDENTIALS,
  getStoredCredentials,
} from '../services/authService';
import { AuthSession } from '../types/erp';

interface LoginScreenProps {
  onLoginSuccess: (session: AuthSession) => void;
  logoutNotice: string | null;
  onDismissNotice: () => void;
  businessName?: string;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onLoginSuccess,
  logoutNotice,
  onDismissNotice,
  businessName,
  theme,
  onToggleTheme,
}) => {
  const storedCreds = getStoredCredentials();
  const isCustomCredentials = storedCreds.isCustom;

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const result = authenticateOwner(identifier, password);
    if (!result.success || !result.session) {
      setError(result.error || 'Unable to sign in.');
      return;
    }
    onDismissNotice();
    onLoginSuccess(result.session);
  };

  const handleFillDemo = () => {
    if (isCustomCredentials) return;
    setIdentifier(DEMO_CREDENTIALS.username);
    setPassword(DEMO_CREDENTIALS.password);
    setError(null);
  };

  const handleQuickDemoSignIn = () => {
    if (isCustomCredentials) return;
    setError(null);
    const result = authenticateOwner(DEMO_CREDENTIALS.username, DEMO_CREDENTIALS.password);
    if (result.success && result.session) {
      onDismissNotice();
      onLoginSuccess(result.session);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-slate-50 flex flex-col justify-between">
      <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap truncate">
              {businessName?.trim() ? businessName : 'MOHIT'}
            </span>
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              <span>Owner Access</span>
              <span aria-hidden="true">·</span>
              <span>Local-First Storage</span>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Dark</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Left column: Clear context & security posture */}
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6 order-2 lg:order-1">
            <div className="space-y-3">
              <p className="text-xs font-medium text-indigo-700 dark:text-cyan-400 tracking-wide">
                Business Management Workspace
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 dark:text-slate-50 tracking-tight leading-tight text-balance">
                Fast, dependable operations built for daily business control.
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
                Manage billing, stock alerts, daily cashbook, and GST business settings in one
                unified workspace with zero recurring software fees.
              </p>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-800 pt-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-700 dark:text-emerald-400 shrink-0">
                  <HardDrive className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Local Backup Active by Default
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Your business profile, bank details, UPI ID, and signature image stay saved in
                    your browser storage and are ready for Firebase Auth upgrade anytime.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-700 dark:text-cyan-400 shrink-0">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    60-Minute Inactivity Auto-Lock
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Sessions automatically lock and return to this screen after 1 hour with no
                    mouse, scroll, click, or keyboard activity.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right column: Owner Login Form */}
          <div className="lg:col-span-6 flex items-center order-1 lg:order-2">
            <div className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8">
              <div className="mb-6">
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-50">
                  Owner Sign In
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Enter your owner credentials to unlock the ERP workspace.
                </p>
              </div>

              {logoutNotice && (
                <div
                  role="alert"
                  className="mb-5 flex items-start gap-3 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200"
                >
                  <Clock className="w-4 h-4 text-amber-700 dark:text-amber-400 mt-0.5 shrink-0" />
                  <div className="flex-1">
                    <p className="font-medium">{logoutNotice}</p>
                    <p className="text-xs text-amber-800 dark:text-amber-300/90 mt-0.5">
                      Please sign in again to resume your session.
                    </p>
                  </div>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mb-5 flex items-start gap-2.5 rounded-lg border border-red-200 dark:border-red-500/40 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-sm text-red-800 dark:text-red-200"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="owner-identifier"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Email or Username
                  </label>
                  <input
                    id="owner-identifier"
                    type="text"
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={isCustomCredentials ? 'Enter your username' : 'admin'}
                    className="w-full h-11 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 dark:focus:ring-cyan-500 focus:border-indigo-600 dark:focus:border-cyan-500 transition-colors"
                  />
                </div>

                <div>
                  <label
                    htmlFor="owner-password"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="owner-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                      className="w-full h-11 pl-3.5 pr-11 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0b0f17] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 dark:focus:ring-cyan-500 focus:border-indigo-600 dark:focus:border-cyan-500 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full h-11 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-cyan-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#111827] cursor-pointer"
                >
                  <Lock className="w-4 h-4" />
                  <span>Sign In to Workspace</span>
                </button>
              </form>

              {/* Default Demo Login Panel (shown only until custom owner credentials are configured) */}
              <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
                {!isCustomCredentials ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                      <div className="flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                        <span>Demo Owner Login:</span>
                        <code className="font-mono font-medium text-slate-900 dark:text-cyan-300 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                          admin
                        </code>
                        <span aria-hidden="true">/</span>
                        <code className="font-mono font-medium text-slate-900 dark:text-cyan-300 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                          1234
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={handleFillDemo}
                        className="text-xs font-medium text-indigo-700 dark:text-cyan-400 hover:text-indigo-800 dark:hover:text-cyan-300 underline underline-offset-2 whitespace-nowrap cursor-pointer"
                      >
                        Fill Credentials
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleQuickDemoSignIn}
                      className="w-full h-10 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                    >
                      One-Click Demo Sign In (admin / 1234)
                    </button>
                  </>
                ) : (
                  <div className="flex items-center justify-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <KeyRound className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Custom owner credentials active</span>
                  </div>
                )}

                <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
                  Authentication adapter ready for Firebase Auth migration.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="w-full border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
        <div className="max-w-6xl mx-auto px-6 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>
            {businessName?.trim() ? businessName : 'MOHIT'} · Free-Tier Local Edition
          </span>
          <span>Automatic logout after 60 minutes of inactivity</span>
        </div>
      </footer>
    </div>
  );
};
