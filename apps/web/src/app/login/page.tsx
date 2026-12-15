'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api, setAccessToken, ApiError } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';

type Mode = 'password' | 'otp';
type OtpChannel = 'EMAIL' | 'MOBILE';

const HERO_IMG = '/img/login-hero.png';

const MISSION = 'Balanced, dietitian-approved meals planned around each patient\u2019s recovery — from our cloud kitchen to the bedside.';

/** Sage panel texture from the reference: scattered outline health/leaf icons, low contrast. */
function PanelIcons() {
  // Anchored to panel edges (left/right/top bands) so the centered card never covers them.
  const items = [
    { d: 'M20.8 8.6c0 5-6.4 9.4-8.8 10.9C9.6 18 3.2 13.6 3.2 8.6a4.9 4.9 0 0 1 8.8-2.9 4.9 4.9 0 0 1 8.8 2.9Z', l: '3%', t: '14%', s: 72, r: 14 }, // heart
    { d: 'M12 5v14M5 12h14', right: '6%', t: '7%', s: 56, r: 8 }, // medical cross
    { d: 'M3 12h4l2-5 4 10 2-5h6', right: '4%', t: '28%', s: 64, r: -6 }, // pulse
    { d: 'M6 3v6a6 6 0 0 0 12 0V3M4 21h16M12 15v6', l: '4%', t: '40%', s: 58, r: 6 }, // medical bag
    { d: 'M7 3v5a5 5 0 0 0 10 0V3M12 13v8M8 21h8', right: '6%', t: '62%', s: 60, r: 10 }, // leaf sprout
    { d: 'M4.5 12.5 10 18 19.5 6.5', right: '5%', t: '82%', s: 54, r: -8 }, // check
    { d: 'M12 21s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9Z', l: '5%', t: '78%', s: 64, r: -12 }, // small heart bottom-left
  ];
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      {items.map((it, i) => (
        <svg key={i} width={it.s} height={it.s} viewBox="0 0 24 24" className="absolute opacity-40" style={it.right ? { right: it.right, top: it.t, transform: `rotate(${it.r}deg)` } : { left: it.l, top: it.t, transform: `rotate(${it.r}deg)` }}>
          <path d={it.d} fill="none" stroke="#9db9a5" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ))}
    </div>
  );
}

/** Big soft leaf shapes, top-right and bottom-right corners (reference texture). */
function CornerLeaves() {
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <path d="M100 0 C 78 8 66 26 70 48 C 74 70 92 84 100 88 Z" fill="#c9ddcf" opacity="0.55" />
      <path d="M100 100 C 76 92 62 76 68 56 C 74 36 94 28 100 30 Z" fill="#b7d3c1" opacity="0.5" />
    </svg>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const [mode, setMode] = useState<Mode>('password');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [otpChannel, setOtpChannel] = useState<OtpChannel>('EMAIL');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [otpStage, setOtpStage] = useState<'request' | 'verify'>('request');
  const [showPw, setShowPw] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotStage, setForgotStage] = useState<'request' | 'reset'>('request');
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [forgotMsg, setForgotMsg] = useState<string | null>(null);
  const [forgotErr, setForgotErr] = useState<string | null>(null);
  const [forgotBusy, setForgotBusy] = useState(false);

  useEffect(() => { useAuthStore.getState().hydrate(); }, []);

  const done = (payload: { accessToken: string; user: { userId: string; hospitalId: string | null; role: string; fullName: string; email?: string; mobile?: string } }) => {
    setAccessToken(payload.accessToken);
    setSession(payload.user);
    router.replace(payload.user.role === 'PENDING' ? '/onboarding' : '/dashboard');
  };

  const loginPassword = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      const r = await api<{ accessToken: string; user: Parameters<typeof done>[0]['user'] }>('/auth/login/password', { method: 'POST', body: JSON.stringify({ email: identifier, password }) }, { auth: false });
      if (!r.success || !r.data) throw new ApiError(r.error?.code ?? 'INTERNAL', r.error?.message ?? 'Login failed');
      done(r.data);
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Login failed'); } finally { setBusy(false); }
  };

  const requestOtp = async () => {
    setErr(null); setInfo(null); setBusy(true);
    try {
      const r = await api('/auth/otp/request', { method: 'POST', body: JSON.stringify({ identifier, channel: otpChannel }) }, { auth: false });
      if (!r.success) throw new ApiError(r.error?.code ?? 'INTERNAL', r.error?.message ?? 'Could not send code');
      setInfo('Code sent. It expires in 5 minutes.');
      setOtpStage('verify');
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Failed'); } finally { setBusy(false); }
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      const v = await api('/auth/otp/verify', { method: 'POST', body: JSON.stringify({ identifier, channel: otpChannel, code, context: 'LOGIN' }) }, { auth: false });
      if (!v.success || !v.data) throw new ApiError(v.error?.code ?? 'INVALID_OTP', v.error?.message ?? 'Invalid code');
      done(v.data as { accessToken: string; user: Parameters<typeof done>[0]['user'] });
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Verification failed'); } finally { setBusy(false); }
  };

  /* ------------------------------------------------- password reset (V2.4) */

  const forgotRequest = async () => {
    setForgotErr(null); setForgotMsg(null); setForgotBusy(true);
    try {
      const r = await api('/auth/password/forgot', { method: 'POST', body: JSON.stringify({ email: forgotEmail }) }, { auth: false });
      if (!r.success) throw new ApiError(r.error?.code ?? 'INTERNAL', r.error?.message ?? 'Could not send reset email');
      // Non-enumerable: same message whether or not the account exists.
      setForgotMsg('If that account exists, a 6-digit reset code has been emailed. It expires in 5 minutes.');
      setForgotStage('reset');
    } catch (ex) { setForgotErr(ex instanceof Error ? ex.message : 'Failed'); } finally { setForgotBusy(false); }
  };

  const forgotReset = async () => {
    setForgotErr(null); setForgotBusy(true);
    try {
      const r = await api('/auth/password/reset', { method: 'POST', body: JSON.stringify({ email: forgotEmail, code: resetCode, newPassword }) }, { auth: false });
      if (!r.success) throw new ApiError(r.error?.code ?? 'INTERNAL', r.error?.message ?? 'Reset failed');
      setForgotMsg('Password updated. Sign in with your new password.');
      setTimeout(() => { setForgotOpen(false); setForgotStage('request'); setForgotMsg(null); }, 1800);
    } catch (ex) { setForgotErr(ex instanceof Error ? ex.message : 'Failed'); } finally { setForgotBusy(false); }
  };

  return (
    <div className="min-h-dvh grid lg:grid-cols-2">
      {/* ─── Left panel: white/ivory brand column (reference image) ─── */}
      <div className="relative hidden lg:flex flex-col bg-[#F7F8F5] text-slate-800 px-16 py-10 gap-10">
        {/* Brand */}
        <div className="flex items-center gap-2">
          <span aria-hidden className="grid place-items-center w-9 h-9 rounded-xl bg-[#14555C] text-white font-extrabold">N</span>
          <p className="text-2xl font-bold tracking-tight">
            <span className="text-[#2E7D32]">Nutri</span><span className="text-[#14555C]">Cloud</span>
          </p>
        </div>

        {/* Hero photo */}
        <div className="flex-1 flex items-center">
          <div className="w-full max-w-xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={HERO_IMG}
              alt="Chef serving a fresh, balanced meal tray in a hospital ward"
              className="w-full h-72 xl:h-80 object-cover rounded-2xl shadow-sm"
            />
            <h1 className="mt-8 text-4xl xl:text-[42px] font-bold leading-tight text-[#16697A]">
              Eat Healthy, Heal Better
            </h1>
            <p className="mt-3 text-lg text-slate-700 leading-relaxed">
              Hospital Cloud Kitchen | Personalized Nutrition for Recovery
            </p>
          </div>
        </div>

        {/* Mission block */}
        <div className="flex items-start gap-4 max-w-xl">
          <span aria-hidden className="grid place-items-center shrink-0 w-11 h-11 rounded-full bg-[#DCEFE0]">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#2E7D32" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" /><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" /></svg>
          </span>
          <div>
            <p className="text-lg font-semibold text-slate-800">Our Mission</p>
            <p className="mt-1 text-[15px] leading-relaxed text-slate-600">{MISSION}</p>
          </div>
        </div>
      </div>

      {/* ─── Right panel: sage texture + centered white card (reference image) ─── */}
      <div className="relative flex flex-col overflow-hidden bg-[#DCE8DC]">
        {/* Reference: subtle vertical gradient, slightly darker bottom */}
        <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-[#E4EFE7]/60 via-transparent to-[#D4E4DA]/80" />
        <CornerLeaves />
        <PanelIcons />

        {/* Mobile brand (single column on phones) */}
        <div className="relative z-10 flex lg:hidden items-center gap-2 px-6 pt-6">
          <span aria-hidden className="grid place-items-center w-8 h-8 rounded-lg bg-[#14555C] text-white font-extrabold text-sm">N</span>
          <p className="text-xl font-bold"><span className="text-[#2E7D32]">Nutri</span><span className="text-[#14555C]">Cloud</span></p>
        </div>

        <div className="relative z-10 flex flex-1 items-center justify-center p-6">
          <div className="w-full max-w-md rounded-xl bg-white shadow-[0_10px_30px_rgba(22,105,122,0.12)] p-8">
            {/* Heading with check icon, as in the reference */}
            <div className="flex items-center gap-3">
              <span aria-hidden className="grid place-items-center w-9 h-9 rounded-full bg-[#DCEFE0]">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#22A05A" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
              </span>
              <h1 className="text-2xl font-bold text-slate-900">Sign in to NutriCloud</h1>
            </div>

            {err ? <p role="alert" className="mt-4 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{err}</p> : null}
            {info ? <p className="mt-4 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">{info}</p> : null}

            {mode === 'password' ? (
              <form onSubmit={loginPassword} className="mt-5 space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-1.5 text-slate-600" htmlFor="email">Email</label>
                  <input
                    id="email"
                    className="w-full rounded-lg border border-slate-400 bg-white px-3.5 h-11 text-[15px] text-slate-900 outline-none focus:ring-2 focus:ring-[#16697A] transition"
                    type="email"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Email Address or Patient ID"
                  />
                </div>
                <div>
                  <div className="flex items-baseline justify-between mb-1.5">
                    <label className="block text-sm font-medium text-slate-600" htmlFor="pw">Password</label>
                    <button type="button" onClick={() => { setMode('otp'); setErr(null); setInfo(null); }} className="text-xs font-medium text-[#16697A] hover:underline">
                      Use OTP instead
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="pw"
                      className="w-full rounded-lg border border-slate-400 bg-white pl-3.5 pr-11 h-11 text-[15px] text-slate-900 outline-none focus:ring-2 focus:ring-[#16697A] transition"
                      type={showPw ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                    />
                    <button type="button" aria-label={showPw ? 'Hide value' : 'Reveal value'} onClick={() => setShowPw(!showPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-[#16697A]">
                      {showPw ? (
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-10-8-10-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" /><path d="m1 1 22 22" /></svg>
                      ) : (
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></svg>
                      )}
                    </button>
                  </div>
                  <button type="button" onClick={() => { setForgotOpen(true); setForgotStage('request'); setForgotMsg(null); setForgotErr(null); setForgotEmail(identifier); }} className="mt-2 block ml-auto text-right text-sm font-medium text-[#16697A] hover:underline">Forgot Password?</button>
                </div>
                <button className="w-full h-11 rounded-lg bg-[#16697A] hover:bg-[#125563] text-white font-semibold flex items-center justify-center gap-2 transition disabled:opacity-50" disabled={busy}>
                  {busy ? 'Signing in…' : 'Log in'}
                  <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>
                </button>
              </form>
            ) : (
              <div className="mt-5 space-y-4">
                <div>
                  <div className="flex items-baseline justify-between mb-1.5">
                    <label className="block text-sm font-medium text-slate-600" htmlFor="oid">{otpChannel === 'EMAIL' ? 'Email' : 'Mobile (Indian)'}</label>
                    <button type="button" onClick={() => { setMode('password'); setErr(null); setInfo(null); setOtpStage('request'); }} className="text-xs font-medium text-[#16697A] hover:underline">
                      Use password instead
                    </button>
                  </div>
                  <input
                    id="oid"
                    className="w-full rounded-lg border border-slate-400 bg-white px-3.5 h-11 text-[15px] text-slate-900 outline-none focus:ring-2 focus:ring-[#16697A] transition"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={otpChannel === 'EMAIL' ? 'you@hospital.in' : '98XXXXXXXX'}
                  />
                  <div className="mt-3 flex gap-2" role="radiogroup" aria-label="OTP channel">
                    <button type="button" role="radio" aria-checked={otpChannel === 'EMAIL'} onClick={() => setOtpChannel('EMAIL')} className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${otpChannel === 'EMAIL' ? 'bg-[#16697A] text-white border-[#16697A]' : 'text-slate-600 border-slate-300 hover:border-[#16697A]'}`}>Email OTP</button>
                    <button type="button" role="radio" aria-checked={otpChannel === 'MOBILE'} onClick={() => setOtpChannel('MOBILE')} className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${otpChannel === 'MOBILE' ? 'bg-[#16697A] text-white border-[#16697A]' : 'text-slate-600 border-slate-300 hover:border-[#16697A]'}`}>Mobile OTP (MSG91)</button>
                  </div>
                </div>
                {otpStage === 'request' ? (
                  <button className="w-full h-11 rounded-lg bg-[#16697A] hover:bg-[#125563] text-white font-medium transition disabled:opacity-50" disabled={busy || !identifier} onClick={requestOtp}>{busy ? 'Sending…' : 'Send code'}</button>
                ) : (
                  <form onSubmit={verifyOtp} className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium mb-1.5 text-slate-600" htmlFor="code">6-digit code</label>
                      <input
                        id="code"
                        className="w-full rounded-lg border border-slate-400 bg-white px-3.5 h-11 text-[15px] tracking-[0.4em] text-slate-900 outline-none focus:ring-2 focus:ring-[#16697A] transition"
                        inputMode="numeric"
                        maxLength={6}
                        pattern="\d{6}"
                        required
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                      />
                    </div>
                    <button className="w-full h-11 rounded-lg bg-[#16697A] hover:bg-[#125563] text-white font-medium transition disabled:opacity-50" disabled={busy || code.length !== 6}>{busy ? 'Verifying…' : 'Verify & sign in'}</button>
                    <button type="button" className="w-full h-11 rounded-lg border border-slate-300 text-slate-700 font-medium hover:bg-slate-50 transition" onClick={requestOtp} disabled={busy}>Resend</button>
                  </form>
                )}
                <p className="text-xs text-slate-500 leading-relaxed">Codes are delivered by the configured provider (Resend / MSG91). Never share codes.</p>
              </div>
            )}

            <p className="mt-6 text-center text-sm text-slate-600">
              Don&apos;t have an account? <a href="/signup" className="font-medium text-[#16697A] hover:underline">Sign Up</a>
            </p>
          </div>
        </div>
      </div>

      {/* Forgot-password flow (V2.4): request OTP-protected reset, then set new password. */}
      {forgotOpen ? (
        <div
          className="fixed inset-0 z-[120] grid place-items-center p-4 bg-slate-900/40 backdrop-blur-sm"
          role="dialog" aria-modal="true" aria-label="Reset password"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setForgotOpen(false); }}
        >
          <div className="card w-full max-w-sm !p-6 space-y-4 bg-white">
            <h3 className="text-lg font-semibold text-slate-900">Reset password</h3>
            {forgotStage === 'request' ? (
              <>
                <p className="text-sm text-slate-500">We&apos;ll email a 6-digit code to verify it&apos;s you.</p>
                <input
                  className="w-full rounded-lg border border-slate-400 bg-white px-3.5 h-11 text-[15px] outline-none focus:ring-2 focus:ring-[#16697A]"
                  type="email" placeholder="your@email.in" value={forgotEmail} onChange={(e) => setForgotEmail(e.target.value)} autoFocus
                />
                <button className="w-full h-11 rounded-lg bg-[#16697A] hover:bg-[#125563] text-white font-semibold transition disabled:opacity-50" disabled={forgotBusy || !forgotEmail.includes('@')} onClick={forgotRequest}>
                  {forgotBusy ? 'Sending…' : 'Send reset code'}
                </button>
              </>
            ) : (
              <>
                <p className="text-sm text-slate-500">Enter the emailed code and your new password (min 8 characters). All active sessions will be signed out.</p>
                <input className="w-full rounded-lg border border-slate-400 bg-white px-3.5 h-11 text-[15px] outline-none focus:ring-2 focus:ring-[#16697A]" inputMode="numeric" placeholder="6-digit code" value={resetCode} onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))} autoFocus />
                <input className="w-full rounded-lg border border-slate-400 bg-white px-3.5 h-11 text-[15px] outline-none focus:ring-2 focus:ring-[#16697A]" type="password" placeholder="New password (min 8 chars)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} minLength={8} />
                <button className="w-full h-11 rounded-lg bg-[#16697A] hover:bg-[#125563] text-white font-semibold transition disabled:opacity-50" disabled={forgotBusy || resetCode.length !== 6 || newPassword.length < 8} onClick={forgotReset}>
                  {forgotBusy ? 'Updating…' : 'Set new password'}
                </button>
              </>
            )}
            {forgotMsg ? <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">{forgotMsg}</p> : null}
            {forgotErr ? <p role="alert" className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{forgotErr}</p> : null}
            <button type="button" className="w-full text-xs font-medium text-slate-500 hover:text-[#16697A]" onClick={() => setForgotOpen(false)}>Close</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
