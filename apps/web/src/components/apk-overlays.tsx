'use client';
import type { SessionUser } from '@/lib/auth-store';
import { cn } from './ui';

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  readAt: string | null;
}

export function ApkMessagesSheet({
  open,
  onClose,
  unread,
  loading,
  messages,
  markRead,
  markAllRead,
}: {
  open: boolean;
  onClose: () => void;
  unread: number;
  loading: boolean;
  messages: NotificationItem[];
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-x-0 top-14 bottom-16 z-40 bg-slate-950/45 flex items-end" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full max-h-[75vh] rounded-t-3xl bg-card border-t border-slate-200 dark:border-slate-800 p-4 flex flex-col shadow-2xl">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-bold text-base text-slate-900 dark:text-white">Messages &amp; Alerts</h2>
          <div className="flex items-center gap-3">
            {unread > 0 && (
              <button type="button" onClick={() => void markAllRead()} className="text-xs font-semibold text-brand-700 dark:text-brand-300">
                Mark all read
              </button>
            )}
            <button type="button" onClick={onClose} className="text-xs text-slate-500">Close</button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto py-2">
          {loading ? (
            <p className="text-xs text-slate-400 text-center py-6">Loading messages...</p>
          ) : messages.length ? (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {messages.map((m) => (
                <li key={m.id} className={cn('py-3 space-y-1', m.readAt ? 'opacity-65' : '')}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{m.title}</p>
                    {!m.readAt && (
                      <button type="button" onClick={() => void markRead(m.id)} className="text-xs text-brand-700 dark:text-brand-300 font-medium shrink-0">
                        Read
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{m.body}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-400 text-center py-8">No messages yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}

export function ApkAccountSheet({
  open,
  onClose,
  user,
  dark,
  toggleTheme,
  logout,
}: {
  open: boolean;
  onClose: () => void;
  user: SessionUser | null;
  dark: boolean;
  toggleTheme: () => void;
  logout: () => Promise<void>;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-x-0 top-14 bottom-16 z-40 bg-slate-950/45 flex items-end" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full rounded-t-3xl bg-card border-t border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/img/nutricloud-logo.png" alt="NutriCloud" className="h-12 w-12 rounded-xl bg-white p-1 border border-slate-200" />
            <div>
              <p className="font-bold text-base text-slate-900 dark:text-white">{user?.fullName ?? 'NutriCloud Staff'}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{user?.email ?? user?.mobile ?? ''}</p>
              <span className="inline-block mt-1 badge bg-brand-100 text-brand-800 dark:bg-brand-950 dark:text-brand-200">
                {user?.role.replaceAll('_', ' ')}
              </span>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-xs text-slate-500">Close</button>
        </div>
        <div className="grid grid-cols-2 gap-2.5 pt-2">
          <button type="button" onClick={toggleTheme} className="btn-ghost justify-center text-sm">
            {dark ? '☀ Light Theme' : '☾ Dark Theme'}
          </button>
          <button type="button" onClick={() => void logout()} className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold py-2.5 text-sm">
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
