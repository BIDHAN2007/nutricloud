import Link from 'next/link';
import { RoleChoiceCards } from '@/components/role-auth-view';
import { ThemeToggle } from '@/components/theme-toggle';

export default function ChooseRolePage() {
  return (
    <div className="min-h-dvh bg-surface text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full border-b border-slate-200/80 dark:border-slate-800 bg-card/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 sm:px-6 py-3.5">
          <Link href="/" className="flex items-center gap-2 font-bold text-lg text-slate-900 dark:text-slate-100">
            <span aria-hidden className="grid h-8 w-8 place-items-center rounded-xl bg-brand-700 text-white text-xs font-extrabold">N</span>
            <span>
              <span className="text-brand-700 dark:text-brand-300">Nutri</span>Cloud
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <Link href="/" className="btn-ghost px-3 py-1.5 text-sm">Home</Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:py-14">
        <div className="w-full max-w-4xl">
          <div className="text-center mb-8">
            <div className="inline-flex items-center gap-2 text-brand-700 dark:text-brand-300 font-bold text-xl">
              <span aria-hidden className="grid h-9 w-9 place-items-center rounded-xl bg-brand-700 text-white text-sm font-extrabold shadow-sm">N</span>
              <span>NutriCloud</span>
            </div>
            <h1 className="mt-4 text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Welcome to NutriCloud
            </h1>
            <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-xl mx-auto">
              Please select your role to continue
            </p>
          </div>

          <RoleChoiceCards mode="both" />

          <p className="mt-7 text-center text-sm text-slate-600 dark:text-slate-300">
            Already have an account?{' '}
            <Link href="/login" className="font-semibold text-brand-700 dark:text-brand-300 hover:underline">
              Log in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
