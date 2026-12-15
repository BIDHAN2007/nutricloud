'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, setAccessToken, ApiError } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';

const HERO_IMG = '/img/signup-hero.png';

/** Faint line-art doodles on mint, as in the reference (apples, hearts, leaves, notes). */
function Doodles() {
  const items = [
    { d: 'M12 20.8C7 17 3 14 3 9.5 3 6.5 5.5 4 8 4c1.8 0 3.2.9 4 2.2C12.8 4.9 14.2 4 16 4c2.5 0 5 2.5 5 5.5 0 4.5-4 7.5-9 11.3Z', l: '4%', t: '16%', s: 52, r: -10 }, // heart
    { d: 'M12 6c-3 0-5.5 2.5-5.5 6.5S9 20 12 20s5.5-4 5.5-7.5S15 6 12 6ZM12 3c0-1 .8-2 2-2', l: '12%', t: '58%', s: 56, r: 12 }, // apple
    { d: 'M4 19c0-6 4-11 16-13M6 13c2-4 6-6 10-6', right: '8%', t: '12%', s: 58, r: 8 }, // note (chart)
    { d: 'M7 3v5a5 5 0 0 0 10 0V3M12 13v8M8 21h8', right: '6%', t: '56%', s: 62, r: -12 }, // sprout
    { d: 'M3 12h4l2-5 4 10 2-5h6', l: '20%', t: '82%', s: 54, r: 6 }, // pulse
    { d: 'M20.8 8.6c0 5-6.4 9.4-8.8 10.9C9.6 18 3.2 13.6 3.2 8.6a4.9 4.9 0 0 1 8.8-2.9 4.9 4.9 0 0 1 8.8 2.9Z', right: '12%', t: '84%', s: 50, r: 14 }, // heart small
  ];
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      {items.map((it, i) => (
        <svg key={i} width={it.s} height={it.s} viewBox="0 0 24 24" className="absolute opacity-30" style={it.right ? { right: it.right, top: it.t, transform: `rotate(${it.r}deg)` } : { left: it.l, top: it.t, transform: `rotate(${it.r}deg)` }}>
          <path d={it.d} fill="none" stroke="#A9CBB7" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ))}
    </div>
  );
}

/** The reference uses a flag + code prefix on the phone field. */
function PhonePrefix() {
  return (
    <span className="inline-flex items-center gap-1.5 border-r border-slate-300 pr-2.5 text-[15px] text-slate-700 select-none">
      <svg width="22" height="15" viewBox="0 0 22 15" aria-hidden>
        <rect width="22" height="5" fill="#FF9933"/>
        <rect y="5" width="22" height="5" fill="#FFFFFF"/>
        <rect y="10" width="22" height="5" fill="#138808"/>
        <circle cx="11" cy="7.5" r="2.4" fill="none" stroke="#000080" strokeWidth="0.8"/>
        <circle cx="11" cy="7.5" r="1" fill="#000080"/>
      </svg>
      +91
    </span>
  );
}

export default function SignupPage() {
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [address, setAddress] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      const r = await api<{ accessToken: string; user: { userId: string; hospitalId: string | null; role: string; fullName: string } }>(
        '/auth/register/password',
        { method: 'POST', body: JSON.stringify({ email, password, fullName, mobile: mobile || undefined, address: address || undefined }) },
        { auth: false }
      );
      if (!r.success || !r.data) throw new ApiError(r.error?.code ?? 'INTERNAL', r.error?.message ?? 'Registration failed');
      setAccessToken(r.data.accessToken);
      setSession(r.data.user);
      router.replace(r.data.user.role === 'PENDING' ? '/onboarding' : '/dashboard');
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Registration failed');
    } finally { setBusy(false); }
  };

  return (
    <div className="min-h-dvh bg-[#E4F1E9] relative overflow-hidden">
      <Doodles />

      {/* Navbar (white, full width — as in the reference) */}
      <nav className="relative z-10 bg-white border-b border-black/5">
        <div className="max-w-6xl mx-auto h-14 px-4 sm:px-6 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2" aria-label="NutriCloud home">
            <span aria-hidden className="grid place-items-center w-8 h-8 rounded-lg bg-[#14555C] text-white font-extrabold text-sm">N</span>
            <p className="text-xl font-bold tracking-tight"><span className="text-[#1B6E45]">Nutri</span><span className="text-[#14543A]">Cloud</span></p>
          </Link>
          <div className="hidden sm:flex items-center gap-8 text-[15px] text-[#333]">
            <Link href="/" className="hover:text-[#1B6E45] transition">Home</Link>
            <Link href="/#features" className="hover:text-[#1B6E45] transition">About</Link>
            <Link href="/#features" className="hover:text-[#1B6E45] transition">Support</Link>
          </div>
        </div>
      </nav>

      {/* Main: left photo+heading, right card */}
      <main className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 py-8 lg:py-12 grid lg:grid-cols-[1fr_420px] gap-10 items-center">
        {/* Left column */}
        <section className="max-w-xl">
          <div className="rounded-xl overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={HERO_IMG} alt="Chef carrying a fresh meal tray through a bright hospital ward" className="w-full h-64 sm:h-80 object-cover" />
          </div>
          <h1 className="mt-8 text-4xl sm:text-5xl font-bold leading-[1.1] text-[#1E5B54]">
            Eat Healthy, Heal Better
          </h1>
          <p className="mt-3 text-lg sm:text-xl text-[#1A1A1A]">
            Hospital Cloud Kitchen | Personalized Nutrition for Recovery
          </p>
        </section>

        {/* Right column: Create Account card */}
        <section className="w-full">
          <form onSubmit={submit} className="rounded-[10px] bg-white shadow-[0_4px_12px_rgba(0,0,0,0.1)] p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <span aria-hidden className="grid place-items-center w-8 h-8 rounded-full bg-[#DCEFE0]">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#2E9E4F" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
              </span>
              <h2 className="text-xl font-semibold text-slate-900">Create Account</h2>
            </div>

            {err ? <p role="alert" className="mt-3 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{err}</p> : null}

            <div className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="fullName" className="block text-sm font-bold text-slate-900 mb-1">Full Name</label>
                <input
                  id="fullName" required minLength={2} maxLength={120} value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter Full Name"
                  className="w-full rounded-md border border-[#9CA3AF] bg-white px-3 h-11 text-[15px] text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-[#1F6E6E] transition"
                />
              </div>

              <div>
                <label htmlFor="mobile" className="block text-sm font-bold text-slate-900 mb-1">Phone Number</label>
                <div className="relative">
                  <span className="absolute left-0 inset-y-0 flex items-center pl-3 pointer-events-none">
                    <PhonePrefix />
                  </span>
                  <input
                    id="mobile" type="tel" inputMode="numeric" pattern="[0-9]{10}" maxLength={10}
                    value={mobile} onChange={(e) => setMobile(e.target.value.replace(/\D/g, ''))}
                    placeholder="98XXXXXXXX"
                    className="w-full rounded-md border border-[#9CA3AF] bg-white pl-28 h-11 text-[15px] text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-[#1F6E6E] transition"
                    required
                  />
                </div>
              </div>

              <div>
                <label htmlFor="email" className="block text-sm font-bold text-slate-900 mb-1">Email Address</label>
                <input
                  id="email" type="email" required value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter Email Address"
                  className="w-full rounded-md border border-[#9CA3AF] bg-white px-3 h-11 text-[15px] text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-[#1F6E6E] transition"
                />
              </div>

              <div>
                <label htmlFor="pw" className="block text-sm font-bold text-slate-900 mb-1">Password</label>
                <div className="relative">
                  <input
                    id="pw" type={showPw ? 'text' : 'password'} required minLength={8} maxLength={128}
                    value={password} onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password"
                    className="w-full rounded-md border border-[#9CA3AF] bg-white pl-3 pr-11 h-11 text-[15px] text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-[#1F6E6E] transition"
                  />
                  <button type="button" aria-label={showPw ? 'Hide value' : 'Reveal value'} onClick={() => setShowPw(!showPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-[#1F6E6E]">
                    {showPw ? (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-10-8-10-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" /><path d="m1 1 22 22" /></svg>
                    ) : (
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></svg>
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="address" className="block text-sm font-bold text-slate-900 mb-1">Hospital / Ward or Delivery Address</label>
                <input
                  id="address" required minLength={5} maxLength={240} value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="e.g. Ward 3, Apollo Nagpur Multispeciality"
                  className="w-full rounded-md border border-[#9CA3AF] bg-white px-3 h-11 text-[15px] text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-[#1F6E6E] transition"
                />
              </div>
            </div>

            <button
              type="submit" disabled={busy}
              className="mt-5 w-full h-12 rounded-lg bg-[#1F6E6E] hover:bg-[#17565c] text-white font-semibold text-[15px] transition disabled:opacity-50"
            >
              {busy ? 'Creating account…' : 'Create Account'}
            </button>

            <p className="mt-4 text-center text-[13px] text-slate-600">
              Already have an account? <Link href="/login" className="font-medium text-blue-600 hover:underline">Sign In</Link>
            </p>
          </form>
        </section>
      </main>
    </div>
  );
}
