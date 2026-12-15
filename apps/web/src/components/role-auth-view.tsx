'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, setAccessToken } from '@/lib/api';
import { useAuthStore, type SessionUser } from '@/lib/auth-store';
import { ThemeToggle } from './theme-toggle';

export type AuthRoleKey = 'hospital-admin' | 'dietitian';

interface RoleMeta {
  key: AuthRoleKey;
  title: string;
  cardTitle: string;
  badge: string;
  summary: string;
  loginTitle: string;
  signupTitle: string;
  emailPlaceholder: string;
  demoEmail: string;
  demoPassword: string;
}

export const ROLE_META: Record<AuthRoleKey, RoleMeta> = {
  'hospital-admin': {
    key: 'hospital-admin',
    title: 'Hospital Admin',
    cardTitle: 'I am a Hospital Admin',
    badge: 'Hospital Operations',
    summary: 'Manage kitchen operations, diet plans, staff accounts, billing, and patient admissions.',
    loginTitle: 'Hospital Admin Sign In',
    signupTitle: 'Hospital Admin Sign Up',
    emailPlaceholder: 'admin.apollo@nutricloud.example.in',
    demoEmail: 'admin.apollo@nutricloud.example.in',
    demoPassword: 'ChangeMe#2024',
  },
  dietitian: {
    key: 'dietitian',
    title: 'Dietitian',
    cardTitle: 'I am a Dietitian',
    badge: 'Clinical Nutrition',
    summary: 'Review inpatient profiles, assign therapeutic diet plans, and place meal orders.',
    loginTitle: 'Dietitian Sign In',
    signupTitle: 'Dietitian Sign Up',
    emailPlaceholder: 'sharma.r@nutricloud.example.in',
    demoEmail: 'sharma.r@nutricloud.example.in',
    demoPassword: 'ChangeMe#2024',
  },
};

function AuthHeader({ backHref = '/choose-role', backLabel = 'Choose role' }: { backHref?: string; backLabel?: string }) {
  return (
    <header className="w-full border-b border-slate-200/80 dark:border-slate-800/80 bg-card/90 backdrop-blur">
      <div className="mx-auto flex max-w-4xl items-center justify-between px-4 sm:px-6 py-3.5">
        <Link href="/" className="flex items-center gap-2 font-bold text-lg text-ink">
          <span aria-hidden className="grid h-8 w-8 place-items-center rounded-xl bg-brand-700 text-white text-xs font-extrabold">N</span>
          <span>
            <span className="text-brand-700 dark:text-brand-300">Nutri</span>Cloud
          </span>
        </Link>
        <div className="flex items-center gap-2">
          <Link href={backHref} className="btn-ghost px-3 py-1.5 text-sm">
            {backLabel}
          </Link>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}

export function RoleChoiceCards({
  mode = 'both',
  activeRole,
}: {
  mode?: 'both' | 'login' | 'signup';
  activeRole?: AuthRoleKey;
}) {
  const roles: RoleMeta[] = [ROLE_META['hospital-admin'], ROLE_META.dietitian];

  if (mode !== 'both') {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
        {roles.map((r) => {
          const href = mode === 'login' ? `/login/${r.key}` : `/signup/${r.key}`;
          const active = activeRole === r.key;
          return (
            <Link
              key={r.key}
              href={href}
              className={`rounded-xl border p-3.5 text-left transition ${
                active
                  ? 'border-brand-600 bg-brand-50/90 dark:bg-brand-950/60 dark:border-brand-500 ring-1 ring-brand-500/40'
                  : 'border-slate-200 dark:border-slate-700/80 bg-card hover:border-brand-400 dark:hover:border-brand-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-300">{r.badge}</span>
                {active && <span className="badge bg-brand-700 text-white">Selected</span>}
              </div>
              <p className="mt-1 font-semibold text-sm text-ink">{r.cardTitle}</p>
            </Link>
          );
        })}
      </div>
    );
  }

  return (
    <div className="grid gap-5 md:grid-cols-2">
      {roles.map((r) => (
        <div key={r.key} className="card p-6 sm:p-7 flex flex-col justify-between transition hover:border-brand-500/70">
          <div>
            <span className="inline-flex items-center rounded-full bg-brand-100 dark:bg-brand-950/80 px-3 py-1 text-xs font-semibold text-brand-800 dark:text-brand-200">
              {r.badge}
            </span>
            <h2 className="mt-4 text-xl font-bold text-ink">{r.cardTitle}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{r.summary}</p>
          </div>
          <div className="mt-6 flex flex-wrap gap-2.5">
            <Link href={`/login/${r.key}`} className="btn-primary flex-1 justify-center">
              Sign in
            </Link>
            <Link href={`/signup/${r.key}`} className="btn-ghost flex-1 justify-center">
              Sign up
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}

export function RoleLoginView({ roleKey }: { roleKey?: AuthRoleKey }) {
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const meta = roleKey ? ROLE_META[roleKey] : null;

  const [mode, setMode] = useState<'password' | 'otp' | 'forgot'>('password');
  const [otpChannel, setOtpChannel] = useState<'EMAIL' | 'MOBILE'>('EMAIL');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [code, setCode] = useState('');
  const [otpStage, setOtpStage] = useState<'request' | 'verify'>('request');
  const [forgotStage, setForgotStage] = useState<'request' | 'reset'>('request');
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    useAuthStore.getState().hydrate();
  }, []);

  const done = (payload: { accessToken: string; user: SessionUser }) => {
    setAccessToken(payload.accessToken);
    setSession(payload.user);
    router.replace(payload.user.role === 'PENDING' ? '/onboarding' : '/dashboard');
  };

  const onPasswordLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await api<{ accessToken: string; user: SessionUser }>(
        '/auth/login/password',
        { method: 'POST', body: JSON.stringify({ email: identifier.trim(), password }) },
        { auth: false },
      );
      if (!r.success || !r.data) throw new ApiError(r.error?.code ?? 'INTERNAL', r.error?.message ?? 'Login failed');
      done(r.data);
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  };

  const onRequestOtp = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const r = await api(
        '/auth/otp/request',
        { method: 'POST', body: JSON.stringify({ identifier: identifier.trim(), channel: otpChannel }) },
        { auth: false },
      );
      if (!r.success) throw new ApiError(r.error?.code ?? 'INTERNAL', r.error?.message ?? 'Could not send code');
      setInfo('Code sent. It expires in 5 minutes.');
      setOtpStage('verify');
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : 'Could not send code');
    } finally {
      setBusy(false);
    }
  };

  const onVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const v = await api<{ accessToken: string; user: SessionUser }>(
        '/auth/otp/verify',
        { method: 'POST', body: JSON.stringify({ identifier: identifier.trim(), channel: otpChannel, code: code.trim(), context: 'LOGIN' }) },
        { auth: false },
      );
      if (!v.success || !v.data) throw new ApiError(v.error?.code ?? 'INVALID_OTP', v.error?.message ?? 'Invalid code');
      done(v.data);
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : 'Verification failed');
    } finally {
      setBusy(false);
    }
  };

  const onForgotRequest = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const r = await api('/auth/password/forgot', { method: 'POST', body: JSON.stringify({ email: forgotEmail.trim() }) }, { auth: false });
      if (!r.success) throw new ApiError(r.error?.code ?? 'INTERNAL', r.error?.message ?? 'Could not send reset email');
      setInfo('If that account exists, a 6-digit reset code has been emailed. It expires in 5 minutes.');
      setForgotStage('reset');
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : 'Failed');
    } finally {
      setBusy(false);
    }
  };

  const onForgotReset = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await api(
        '/auth/password/reset',
        { method: 'POST', body: JSON.stringify({ email: forgotEmail.trim(), code: resetCode.trim(), newPassword }) },
        { auth: false },
      );
      if (!r.success) throw new ApiError(r.error?.code ?? 'INTERNAL', r.error?.message ?? 'Reset failed');
      setInfo('Password updated. Sign in with your new password.');
      setMode('password');
      setForgotStage('request');
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : 'Reset failed');
    } finally {
      setBusy(false);
    }
  };

  const fillDemo = (target: AuthRoleKey) => {
    const demo = ROLE_META[target];
    setIdentifier(demo.demoEmail);
    setPassword(demo.demoPassword);
    setError(null);
  };

  const signupHref = roleKey ? `/signup/${roleKey}` : '/signup';

  return (
    <div className="min-h-dvh bg-surface text-ink flex flex-col">
      <AuthHeader />
      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-lg card p-6 sm:p-8">
          <RoleChoiceCards mode="login" activeRole={roleKey} />

          <div className="mb-5">
            <h1 className="text-2xl font-bold text-ink">{meta ? meta.loginTitle : 'Sign in to NutriCloud'}</h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              {meta ? meta.summary : 'Select Hospital Admin or Dietitian above, or enter your hospital staff credentials.'}
            </p>
          </div>

          {error && (
            <div role="alert" className="mb-4 rounded-xl border border-rose-300 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/60 px-3.5 py-2.5 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
          {info && (
            <div className="mb-4 rounded-xl border border-emerald-300 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/60 px-3.5 py-2.5 text-sm text-emerald-800 dark:text-emerald-200">
              {info}
            </div>
          )}

          {mode === 'password' && (
            <form onSubmit={onPasswordLogin} className="space-y-4">
              <div>
                <label htmlFor="email" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Work Email
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={meta ? meta.emailPlaceholder : 'you@hospital.in'}
                  className="input"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="pw" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setForgotEmail(identifier);
                      setError(null);
                      setInfo(null);
                    }}
                    className="text-xs font-medium text-brand-700 dark:text-brand-300 hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="pw"
                    type={showPw ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="input pr-16"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500 dark:text-slate-400 hover:text-ink"
                  >
                    {showPw ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>

              <button type="submit" disabled={busy} className="btn-primary w-full justify-center py-2.5">
                {busy ? 'Signing in...' : 'Log in'}
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode('otp');
                    setOtpStage('request');
                    setError(null);
                    setInfo(null);
                  }}
                  className="text-xs font-medium text-brand-700 dark:text-brand-300 hover:underline"
                >
                  Use OTP instead
                </button>
                {roleKey ? (
                  <button
                    type="button"
                    onClick={() => fillDemo(roleKey)}
                    className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-brand-700 dark:hover:text-brand-300 underline"
                  >
                    Fill demo {meta?.title.toLowerCase()} login
                  </button>
                ) : (
                  <div className="flex gap-3 text-xs">
                    <button type="button" onClick={() => fillDemo('hospital-admin')} className="underline text-slate-600 dark:text-slate-300">
                      Demo Admin
                    </button>
                    <button type="button" onClick={() => fillDemo('dietitian')} className="underline text-slate-600 dark:text-slate-300">
                      Demo Dietitian
                    </button>
                  </div>
                )}
              </div>
            </form>
          )}

          {mode === 'otp' && (
            <form onSubmit={onVerifyOtp} className="space-y-4">
              <div className="flex gap-2">
                {(['EMAIL', 'MOBILE'] as const).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => setOtpChannel(ch)}
                    className={otpChannel === ch ? 'chip chip-on' : 'chip chip-off'}
                  >
                    {ch === 'EMAIL' ? 'Email OTP' : 'Mobile SMS'}
                  </button>
                ))}
              </div>
              <div>
                <label htmlFor="email" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  {otpChannel === 'EMAIL' ? 'Work Email' : 'Mobile Number'}
                </label>
                <input
                  id="email"
                  type={otpChannel === 'EMAIL' ? 'email' : 'tel'}
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={otpChannel === 'EMAIL' ? 'you@hospital.in' : '+919876543210'}
                  className="input"
                />
              </div>
              {otpStage === 'verify' && (
                <div>
                  <label htmlFor="otp" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    6-digit code
                  </label>
                  <input
                    id="otp"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="123456"
                    className="input"
                  />
                </div>
              )}
              {otpStage === 'request' ? (
                <button type="button" onClick={onRequestOtp} disabled={busy || !identifier.trim()} className="btn-primary w-full justify-center py-2.5">
                  {busy ? 'Sending...' : 'Send OTP'}
                </button>
              ) : (
                <button type="submit" disabled={busy} className="btn-primary w-full justify-center py-2.5">
                  {busy ? 'Verifying...' : 'Verify OTP'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMode('password');
                  setError(null);
                  setInfo(null);
                }}
                className="text-xs font-medium text-brand-700 dark:text-brand-300 hover:underline"
              >
                Use password instead
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={forgotStage === 'request' ? onForgotRequest : onForgotReset} className="space-y-4">
              <div>
                <label htmlFor="email" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Account Email
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="you@hospital.in"
                  className="input"
                />
              </div>
              {forgotStage === 'reset' && (
                <>
                  <div>
                    <label htmlFor="resetCode" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      6-digit reset code
                    </label>
                    <input
                      id="resetCode"
                      required
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value)}
                      placeholder="123456"
                      className="input"
                    />
                  </div>
                  <div>
                    <label htmlFor="newPw" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      New password
                    </label>
                    <input
                      id="newPw"
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      className="input"
                    />
                  </div>
                </>
              )}
              <button type="submit" disabled={busy} className="btn-primary w-full justify-center py-2.5">
                {busy ? 'Please wait...' : forgotStage === 'request' ? 'Send reset code' : 'Reset password'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('password');
                  setForgotStage('request');
                  setError(null);
                  setInfo(null);
                }}
                className="text-xs font-medium text-brand-700 dark:text-brand-300 hover:underline"
              >
                Back to password login
              </button>
            </form>
          )}

          <p className="mt-6 border-t border-slate-200 dark:border-slate-800 pt-4 text-center text-sm text-slate-600 dark:text-slate-300">
            New to NutriCloud?{' '}
            <Link href={signupHref} className="font-semibold text-brand-700 dark:text-brand-300 hover:underline">
              {meta ? `Create ${meta.title} account` : 'Sign up'}
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}

export function RoleSignupView({ roleKey }: { roleKey?: AuthRoleKey }) {
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const meta = roleKey ? ROLE_META[roleKey] : null;
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [address, setAddress] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await api<{ accessToken: string; user: SessionUser }>(
        '/auth/register/password',
        {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim(),
            password,
            fullName: fullName.trim(),
            mobile: mobile.trim() || undefined,
            address: address.trim() || undefined,
          }),
        },
        { auth: false },
      );
      if (!r.success || !r.data) throw new ApiError(r.error?.code ?? 'INTERNAL', r.error?.message ?? 'Registration failed');
      setAccessToken(r.data.accessToken);
      setSession(r.data.user);
      router.replace(r.data.user.role === 'PENDING' ? '/onboarding' : '/dashboard');
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : 'Registration failed');
    } finally {
      setBusy(false);
    }
  };

  const loginHref = roleKey ? `/login/${roleKey}` : '/login';

  return (
    <div className="min-h-dvh bg-surface text-ink flex flex-col">
      <AuthHeader />
      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-lg card p-6 sm:p-8">
          <RoleChoiceCards mode="signup" activeRole={roleKey} />

          <div className="mb-5">
            <h1 className="text-2xl font-bold text-ink">{meta ? meta.signupTitle : 'Create NutriCloud Account'}</h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              {meta
                ? `${meta.summary} Your account activates once linked to your hospital.`
                : 'Select Hospital Admin or Dietitian above to create your staff account.'}
            </p>
          </div>

          {error && (
            <div role="alert" className="mb-4 rounded-xl border border-rose-300 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/60 px-3.5 py-2.5 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <form onSubmit={onSubmit} className="space-y-3.5">
            <div>
              <label htmlFor="fullName" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Full Name
              </label>
              <input
                id="fullName"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={roleKey === 'hospital-admin' ? 'Dr. Ananya Rao' : 'Dt. Riya Sharma'}
                className="input"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="mobile" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Mobile Number
                </label>
                <input
                  id="mobile"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="+91 9876543210"
                  className="input"
                />
              </div>
              <div>
                <label htmlFor="email" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Work Email
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={meta ? meta.emailPlaceholder : 'name@hospital.in'}
                  className="input"
                />
              </div>
            </div>

            <div>
              <label htmlFor="pw" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Password
              </label>
              <div className="relative">
                <input
                  id="pw"
                  type={showPw ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="input pr-16"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500 dark:text-slate-400 hover:text-ink"
                >
                  {showPw ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="address" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Hospital / Department
              </label>
              <input
                id="address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Apollo Care Hospital, Clinical Nutrition"
                className="input"
              />
            </div>

            <button type="submit" disabled={busy} className="btn-primary w-full justify-center py-2.5 mt-1">
              {busy ? 'Creating account...' : 'Create Account'}
            </button>
          </form>

          <p className="mt-6 border-t border-slate-200 dark:border-slate-800 pt-4 text-center text-sm text-slate-600 dark:text-slate-300">
            Already have an account?{' '}
            <Link href={loginHref} className="font-semibold text-brand-700 dark:text-brand-300 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
