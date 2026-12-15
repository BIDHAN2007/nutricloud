'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  category: string;
  severity: string;
  readAt: string | null;
  createdAt: string;
}

let cachedUnread = { count: 0, ts: 0 };

export function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(cachedUnread.count);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);

  const loadUnread = async (force = false) => {
    if (!force && Date.now() - cachedUnread.ts < 15_000) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const r = await api<{ count: number }>('/notifications/unread-count').catch(() => null);
    if (r?.success && r.data) {
      const count = r.data.count ?? 0;
      cachedUnread = { count, ts: Date.now() };
      setUnread(count);
    }
  };

  const loadList = async () => {
    setLoading(true);
    const r = await api<NotificationItem[]>('/notifications?page=1&pageSize=12').catch(() => null);
    setLoading(false);
    if (r?.success && Array.isArray(r.data)) setItems(r.data);
  };

  useEffect(() => {
    void loadUnread();
    const timer = setInterval(() => void loadUnread(true), 45_000);
    return () => clearInterval(timer);
  }, []);

  const toggleOpen = () => {
    const next = !open;
    setOpen(next);
    if (next) void loadList();
  };

  const markRead = async (id: string) => {
    const r = await api(`/notifications/${id}/read`, { method: 'POST' });
    if (r.success) {
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)));
      setUnread((c) => Math.max(0, c - 1));
    }
  };

  const markAllRead = async () => {
    const r = await api('/notifications/read-all', { method: 'POST' });
    if (r.success) {
      setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
      setUnread(0);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`Notifications, ${unread} unread`}
        onClick={toggleOpen}
        className="relative btn-ghost px-3 py-1.5 text-sm"
      >
        🔔
        {unread > 0 ? (
          <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 grid place-items-center rounded-full bg-rose-600 text-white text-[10px] font-bold">
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          className="fixed md:absolute right-4 md:left-0 md:right-auto bottom-16 md:bottom-auto md:top-full mt-2 w-80 max-w-[calc(100vw-2rem)] z-[95] card !p-4 shadow-xl space-y-3 text-slate-900 dark:text-slate-100"
          role="dialog"
          aria-label="Notifications"
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
            <span className="font-semibold text-sm">Notifications</span>
            <div className="flex items-center gap-2">
              {unread > 0 ? (
                <button type="button" onClick={markAllRead} className="text-xs text-brand-600 hover:underline">
                  Mark all read
                </button>
              ) : null}
              <button type="button" onClick={() => setOpen(false)} className="text-xs text-slate-400 hover:text-slate-600">
                Close
              </button>
            </div>
          </div>

          {loading ? (
            <p className="text-xs text-slate-400 py-4 text-center">Loading…</p>
          ) : items.length ? (
            <ul className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((n) => (
                <li key={n.id} className={`py-2.5 text-xs space-y-1 ${n.readAt ? 'opacity-65' : ''}`}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">{n.title}</span>
                    {!n.readAt ? (
                      <button type="button" onClick={() => markRead(n.id)} className="text-[11px] text-brand-600 shrink-0 hover:underline">
                        Read
                      </button>
                    ) : null}
                  </div>
                  <p className="text-slate-500 dark:text-slate-400">{n.body}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-400 py-4 text-center">All caught up — no notifications yet.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
