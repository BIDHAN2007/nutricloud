'use client';
import Link from 'next/link';
import { ThemeToggle } from '@/components/theme-toggle';

export default function Onboarding() {
  return (
    <div className="min-h-dvh bg-surface text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full border-b border-slate-200/80 dark:border-slate-800 bg-card/90 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 sm:px-6 py-3.5">
          <Link href="/" className="font-bold text-lg text-brand-700 dark:text-brand-300">NutriCloud</Link>
          <ThemeToggle />
        </div>
      </header>
      <main className="flex-1 flex items-center justify-center p-6">
        <div className="card p-8 max-w-md text-center">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Almost there</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
            Your identity is verified, but no hospital membership exists yet. Ask your hospital administrator to invite you from Staff management, then sign in again.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <Link href="/choose-role" className="btn-primary">Choose role &amp; sign in</Link>
            <Link href="/" className="btn-ghost">Back to home</Link>
          </div>
        </div>
      </main>
    </div>
  );
}
