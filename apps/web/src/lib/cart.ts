import { create } from 'zustand';

export interface CartLine {
  menuItemId: string;
  name: string;
  price: number;
  qty: number;
  imageUrl?: string | null;
  dietType: string;
}

interface CartState {
  lines: CartLine[];
  add: (line: Omit<CartLine, 'qty'>, qty?: number) => void;
  setQty: (menuItemId: string, qty: number) => void;
  remove: (menuItemId: string) => void;
  clear: () => void;
}

const KEY = 'nc_cart';

function persist(lines: CartLine[]) {
  if (typeof window !== 'undefined') localStorage.setItem(KEY, JSON.stringify(lines));
}

/**
 * Kitchen cart. Lines store a snapshot of name/price at add-time; the server
 * re-prices from the live menu on checkout (never trusts client totals).
 */
export const useCart = create<CartState>((set, get) => ({
  lines: [],
  add: (line, qty = 1) => {
    const lines = [...get().lines];
    const i = lines.findIndex((l) => l.menuItemId === line.menuItemId);
    if (i >= 0) lines[i] = { ...lines[i], qty: Math.min(10, lines[i].qty + qty) };
    else lines.push({ ...line, qty });
    persist(lines);
    set({ lines });
  },
  setQty: (menuItemId, qty) => {
    let lines = get()
      .lines.map((l) => (l.menuItemId === menuItemId ? { ...l, qty: Math.max(0, Math.min(10, qty)) } : l))
      .filter((l) => l.qty > 0);
    persist(lines);
    set({ lines });
  },
  remove: (menuItemId) => {
    const lines = get().lines.filter((l) => l.menuItemId !== menuItemId);
    persist(lines);
    set({ lines });
  },
  clear: () => {
    persist([]);
    set({ lines: [] });
  },
}));

/** Load persisted cart after mount (client-only). */
export function hydrateCart(): void {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as CartLine[];
    if (Array.isArray(parsed) && parsed.length) useCart.setState({ lines: parsed });
  } catch {
    /* corrupted cart -> start fresh */
  }
}

export function cartCount(): number {
  return useCart.getState().lines.reduce((s, l) => s + l.qty, 0);
}

export function cartItemTotal(): number {
  return useCart.getState().lines.reduce((s, l) => s + l.qty * l.price, 0);
}
