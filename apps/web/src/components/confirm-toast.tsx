'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { cn } from './ui';

/* -------------------------------------------------------------- Toast system */

interface ToastItem { id: number; kind: 'success' | 'error' | 'info'; text: string; }

interface UiApi {
  toast: (text: string, kind?: ToastItem['kind']) => void;
  /** Open a confirm dialog; resolves true/false. Replaces window.confirm. */
  confirm: (opts: { title: string; body?: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean }) => Promise<boolean>;
  /** Open a prompt-style dialog with one text field; resolves string|null. */
  askText: (opts: { title: string; body?: string; placeholder?: string; submitLabel?: string; minLength?: number }) => Promise<string | null>;
}

const UiContext = createContext<UiApi | null>(null);

export function useUi(): UiApi {
  const ctx = useContext(UiContext);
  if (!ctx) throw new Error('useUi must be used inside <ConfirmToastProvider>');
  return ctx;
}

/* --------------------------------------------------------------- the provider */

export function ConfirmToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pending, setPending] = useState<{
    opts: PendingOpts;
    resolve: (v: boolean | string | null) => void;
    value: string;
  } | null>(null);
  const seq = useRef(0);

  const toast = useCallback((text: string, kind: ToastItem['kind'] = 'info') => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-3), { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const open = useCallback((opts: PendingOpts) => {
    return new Promise<boolean | string | null>((resolve) => {
      setPending({ opts, resolve: resolve as never, value: '' });
    });
  }, []);

  const api = useMemo<UiApi>(() => ({
    toast,
    confirm: async (opts) => Boolean(await open(opts)),
    askText: async (opts) => (await open({ ...opts, input: { placeholder: opts.placeholder, submitLabel: opts.submitLabel, minLength: opts.minLength } })) as string | null,
  }), [toast, open]);

  const close = (result: boolean | string | null) => {
    if (!pending) return;
    pending.resolve(result as never);
    setPending(null);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && pending) close(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pending]);

  const submitInput = () => {
    if (!pending) return;
    const min = pending.opts.input?.minLength ?? 0;
    if (pending.value.trim().length < min) {
      toast(`Please enter at least ${min} characters`, 'error');
      return;
    }
    close(pending.value.trim());
  };

  return (
    <UiContext.Provider value={api}>
      {children}
      {/* Toasts */}
      <div aria-live="polite" className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-[min(24rem,calc(100vw-2rem))]">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={cn(
              'card !p-3.5 text-sm shadow-lg flex items-start gap-2',
              t.kind === 'success' && 'border-l-4 !border-l-emerald-500',
              t.kind === 'error' && 'border-l-4 !border-l-rose-500',
              t.kind === 'info' && 'border-l-4 !border-l-sky-500'
            )}
          >
            <span aria-hidden>{t.kind === 'success' ? '✓' : t.kind === 'error' ? '⚠' : 'ℹ'}</span>
            <span className="min-w-0 break-words">{t.text}</span>
          </div>
        ))}
      </div>
      {/* Confirm / prompt dialog */}
      {pending ? (
        <div
          className="fixed inset-0 z-[110] grid place-items-center p-4 bg-slate-900/40 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={pending.opts.title}
          onMouseDown={(e) => { if (e.target === e.currentTarget) close(null); }}
        >
          <div className="card w-full max-w-md !p-6 space-y-4" onKeyDown={(e) => { if (e.key === 'Enter' && pending.opts.input) submitInput(); }}>
            <h3 className="text-lg font-semibold">{pending.opts.title}</h3>
            {pending.opts.body ? <p className="text-sm text-slate-500 dark:text-slate-400">{pending.opts.body}</p> : null}
            {pending.opts.input ? (
              <input
                autoFocus
                className="input w-full"
                placeholder={pending.opts.input.placeholder}
                value={pending.value}
                onChange={(e) => setPending((p) => (p ? { ...p, value: e.target.value } : p))}
              />
            ) : null}
            <div className="flex gap-2 justify-end">
              <button className="btn-ghost text-sm" onClick={() => close(null)}>Cancel</button>
              <button
                className={cn('text-sm', pending.opts.danger ? 'btn-primary !bg-rose-600 hover:!bg-rose-700' : 'btn-primary')}
                onClick={() => (pending.opts.input ? submitInput() : close(true))}
              >
                {pending.opts.confirmLabel ?? pending.opts.input?.submitLabel ?? 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </UiContext.Provider>
  );
}

type PendingOpts = {
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  input?: { placeholder?: string; submitLabel?: string; minLength?: number };
};
