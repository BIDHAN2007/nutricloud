'use client';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { ReactNode } from 'react';

export function cn(...inputs: Parameters<typeof clsx>) { return twMerge(clsx(inputs)); }

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('card p-5 min-w-0 overflow-hidden', className)}>{children}</div>;
}

export function Stat({ label, value, tone = 'default', sub, className }: { label: string; value: string | number; tone?: 'default' | 'good' | 'warn' | 'info'; sub?: string; className?: string }) {
  const tones = { default: 'text-slate-900 dark:text-white', good: 'text-emerald-600', warn: 'text-amber-600', info: 'text-sky-600' };
  return (
    <Card className={cn('min-w-0', className)}>
      <p className="text-sm text-slate-500 dark:text-slate-400">{label}</p>
      <p className={cn('text-2xl font-semibold mt-1', tones[tone])}>{value}</p>
      {sub ? <p className="text-xs text-slate-400 mt-1">{sub}</p> : null}
    </Card>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    ADMITTED: 'bg-sky-100 text-sky-700 dark:bg-sky-900/60 dark:text-sky-300',
    DISCHARGED: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    PENDING_APPROVAL: 'bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300',
    APPROVED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300',
    REJECTED: 'bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-300',
    DRAFT: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    DUE: 'bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300',
    PAID: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300',
    VOID: 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
    PLACED: 'bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300',
    PREPARING: 'bg-sky-100 text-sky-700 dark:bg-sky-900/60 dark:text-sky-300',
    READY: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300',
    SERVED: 'bg-teal-100 text-teal-700 dark:bg-teal-900/60 dark:text-teal-300',
    CANCELLED: 'bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-300',
  };
  return <span className={cn('badge', map[status] ?? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300')}>{status.replaceAll('_', ' ').toLowerCase()}</span>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-700/60', className)} />;
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="text-center py-14">
      <p className="text-slate-500 dark:text-slate-400">{title}</p>
      {hint ? <p className="text-xs text-slate-400 mt-1">{hint}</p> : null}
    </div>
  );
}

export function ErrorBoundaryFallback({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="card p-6 m-6">
      <h2 className="text-lg font-semibold text-rose-600">Something went wrong</h2>
      <p className="text-sm text-slate-500 mt-1">{error.message}</p>
      <button onClick={reset} className="btn-primary mt-4">Retry</button>
    </div>
  );
}
