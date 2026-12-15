import { create } from 'zustand';

export interface SessionUser { userId: string; hospitalId: string | null; role: string; fullName: string; email?: string; mobile?: string }

interface AuthState {
  user: SessionUser | null;
  hydrated: boolean;
  setSession: (u: SessionUser | null) => void;
  hydrate: () => void;
  logout: () => void;
}

const KEY = 'nc_user';

/**
 * Session store. The user object is persisted alongside the access token so
 * hard navigations (and PWA starts) restore the session shell without a
 * round-trip; the API still authorizes every data call (401 without token).
 */
export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  hydrated: false,
  setSession: (user) => {
    if (typeof window !== 'undefined') {
      if (user) localStorage.setItem(KEY, JSON.stringify(user));
      else localStorage.removeItem(KEY);
    }
    set({ user, hydrated: true });
  },
  hydrate: () => {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(KEY);
      const user = raw ? (JSON.parse(raw) as SessionUser) : null;
      // token must exist too; otherwise the session is dead
      const token = localStorage.getItem('nc_access');
      set({ user: token ? user : null, hydrated: true });
    } catch {
      set({ user: null, hydrated: true });
    }
  },
  logout: () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(KEY);
      localStorage.removeItem('nc_access');
    }
    set({ user: null, hydrated: true });
  },
}));
