import Link from 'next/link';
import { RoleChoiceCards } from '@/components/role-auth-view';
import { ThemeToggle } from '@/components/theme-toggle';

export default function ChooseRolePage() {
  return (
    <div className="min-h-dvh bg-surface text-ink flex flex-col">
      <header className="w-full border-b border-slate-200/80 dark:border-slate-800/80 bg-card/90 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 sm:px-6 py-3.5">
          <Link href="/" className="flex items-center gap-2 font-bold text-lg text-ink">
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

      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:py-16">
        <div className="w-full max-w-3xl">
          <div className="text-center mb-8">
            <p className="inline-flex chip chip-on !cursor-default">Choose your portal</p>
            <h1 className="mt-3 text-3xl sm:text-4xl font-extrabold tracking-tight text-ink">Who is signing in today?</h1>
            <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-xl mx-auto">
              Select your role below to open your dedicated login or sign-up page.
            </p>
          </div>
          <RoleChoiceCards mode="both" />
          <p className="mt-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Looking for general staff login?{' '}
            <Link href="/login" className="font-medium text-brand-700 dark:text-brand-300 hover:underline">
              Use universal sign in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
