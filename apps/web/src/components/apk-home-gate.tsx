'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/lib/auth-store';
import { useIsApk } from '@/lib/use-apk';

/**
 * Rendered strictly inside the Android APK WebView on `/`.
 * Shows clean white screen with bottom slide-up Admin / Dietitian role cards.
 */
export function ApkHomeGate() {
  const router = useRouter();
  const isApk = useIsApk();
  const user = useAuthStore((s) => s.user);
  const hydrated = useAuthStore((s) => s.hydrated);

  useEffect(() => {
    if (!hydrated) useAuthStore.getState().hydrate();
  }, [hydrated]);

  useEffect(() => {
    if (isApk && hydrated && user) {
      router.replace('/dashboard');
    }
  }, [isApk, hydrated, user, router]);

  return (
    <div className="apk-only-flex min-h-dvh w-full flex-col justify-between bg-white text-slate-900">
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-8 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/img/nutricloud-logo.png" alt="NutriCloud" className="h-32 w-32 object-contain" />
        <p className="mt-3 text-sm text-slate-500">Clinical Nutrition &amp; Hospital Care</p>
      </div>

      <div className="apk-slide-up rounded-t-3xl border-t border-slate-200 bg-slate-50/90 px-5 pt-6 pb-8 shadow-2xl space-y-3.5">
        <div className="text-center mb-2">
          <h1 className="text-lg font-bold text-slate-900">Select Your Role</h1>
          <p className="text-xs text-slate-500">Choose a portal to log in or create an account</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex items-center justify-between gap-3">
          <Link href="/login/hospital-admin" className="flex-1 min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#14555C]">Hospital Operations</p>
            <p className="font-bold text-base text-slate-900">I am Hospital Admin</p>
          </Link>
          <div className="flex items-center gap-2 shrink-0">
            <Link href="/login/hospital-admin" className="btn-primary px-3.5 py-2 text-xs">Log In</Link>
            <Link href="/signup/hospital-admin" className="btn-ghost px-3 py-2 text-xs">Sign Up</Link>
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm flex items-center justify-between gap-3">
          <Link href="/login/dietitian" className="flex-1 min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Clinical Nutrition</p>
            <p className="font-bold text-base text-slate-900">I am Dietitian</p>
          </Link>
          <div className="flex items-center gap-2 shrink-0">
            <Link href="/login/dietitian" className="rounded-xl bg-emerald-700 text-white font-semibold px-3.5 py-2 text-xs">Log In</Link>
            <Link href="/signup/dietitian" className="btn-ghost px-3 py-2 text-xs">Sign Up</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
