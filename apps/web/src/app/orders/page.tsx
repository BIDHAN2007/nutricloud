'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { cn } from '@/components/ui';
import { useUi } from '@/components/confirm-toast';

interface OrderItemDTO { nameSnapshot: string; quantity: number; unitPriceInr: string; lineTotalInr: string }
interface OrderDTO {
  id: string; status: string; paymentMethod: string; paymentStatus: string;
  itemTotalInr: string; deliveryInr: string; taxInr: string; grandTotalInr: string;
  wardRoom: string | null; bedNumber: string | null; placedAt: string; readyAt: string | null; servedAt: string | null;
  patient: { fullName: string; mrn: string }; placedBy?: { fullName: string } | null;
  items: OrderItemDTO[];
}

const STEPS = [
  { key: 'PLACED', label: 'Placed', icon: '🧾' },
  { key: 'PREPARING', label: 'Preparing', icon: '👨‍🍳' },
  { key: 'READY', label: 'Ready', icon: '🔔' },
  { key: 'SERVED', label: 'Served', icon: '🍽' },
] as const;

const STATUS_BADGE: Record<string, string> = {
  PLACED: 'bg-slate-100 text-slate-700',
  PREPARING: 'bg-amber-100 text-amber-800',
  READY: 'bg-blue-100 text-blue-800',
  SERVED: 'bg-emerald-100 text-emerald-800',
  CANCELLED: 'bg-rose-100 text-rose-700',
};

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function OrdersPage() {
  const [orders, setOrders] = useState<OrderDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [liveFlash, setLiveFlash] = useState<string | null>(null);
  const params = useSearchParams();
  const placedId = params?.get('placed') ?? null;
  const bump = useRef(0);
  const { confirm, toast } = useUi();

  const load = useCallback(async () => {
    try {
      const r = await api<OrderDTO[]>('/ordering/orders?pageSize=30');
      if (r.success && Array.isArray(r.data)) { setOrders(r.data as OrderDTO[]); setErr(null); }
      else setErr(r.error?.message ?? 'Failed to load orders');
    } catch (ex) { setErr(ex instanceof Error ? ex.message : 'Failed'); } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Live updates over the websocket (order:placed / order:status events).
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const onPlaced = (o: OrderDTO) => {
      setOrders((prev) => [o, ...prev.filter((p) => p.id !== o.id)]);
      setLiveFlash(`New order for ${o.patient?.fullName ?? 'a patient'}`);
    };
    const onStatus = (o: OrderDTO) => {
      setOrders((prev) => prev.map((p) => (p.id === o.id ? o : p)));
      setLiveFlash(`Order is now ${o.status.toLowerCase()}`);
    };
    socket.on('order:placed', onPlaced);
    socket.on('order:status', onStatus);
    return () => {
      socket.off('order:placed', onPlaced);
      socket.off('order:status', onStatus);
    };
  }, []);

  useEffect(() => {
    if (!liveFlash) return;
    bump.current += 1;
    const t = setTimeout(() => setLiveFlash(null), 2600);
    return () => clearTimeout(t);
  }, [liveFlash]);

  const advance = async (o: OrderDTO) => {
    const next = o.status === 'PLACED' ? 'PREPARING' : o.status === 'PREPARING' ? 'READY' : 'SERVED';
    const labels: Record<string, string> = { PREPARING: 'Start preparation', READY: 'Mark as ready', SERVED: 'Mark as served' };
    const okToProceed = await confirm({
      title: labels[next] ?? 'Update status',
      body: `Order for ${o.patient.fullName} (${o.patient.mrn}) — ₹${Number(o.grandTotalInr).toFixed(0)}. The kitchen and ward see this change in real time.`,
      confirmLabel: labels[next],
    });
    if (!okToProceed) return;
    const r = await api(`/ordering/orders/${o.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
    if (!r.success) toast(r.error?.message ?? 'Could not update', 'error');
    else {
      toast(`Order now ${next.toLowerCase()}`, 'success');
      setOrders((prev) => prev.map((p) => (p.id === o.id ? (r.data as OrderDTO) : p)));
    }
  };

  const cancel = async (o: OrderDTO) => {
    const okToProceed = await confirm({
      title: 'Cancel this order?',
      body: `Order for ${o.patient.fullName} (${o.patient.mrn}) — ₹${Number(o.grandTotalInr).toFixed(0)}. Cancellation is visible to the ward and kitchen immediately.`,
      confirmLabel: 'Cancel order',
      danger: true,
    });
    if (!okToProceed) return;
    const r = await api(`/ordering/orders/${o.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'CANCELLED' }) });
    if (!r.success) toast(r.error?.message ?? 'Could not cancel', 'error');
    else {
      toast('Order cancelled', 'info');
      setOrders((prev) => prev.map((p) => (p.id === o.id ? (r.data as OrderDTO) : p)));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="h2">Order Tracking</h1>
        {liveFlash ? (
          <p role="status" className="badge bg-brand-700 text-white px-3 py-1">⚡ {liveFlash}</p>
        ) : (
          <p className="text-xs text-slate-500">Updates arrive live over websockets</p>
        )}
      </div>
      {placedId ? (
        <p className="text-sm text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 rounded-xl px-3 py-2">
          ✓ Order placed successfully — the kitchen has been notified.
        </p>
      ) : null}
      {err ? <p role="alert" className="text-sm text-rose-600 bg-rose-50 dark:bg-rose-950/40 rounded-xl px-3 py-2">{err}</p> : null}

      {loading ? <p className="text-sm text-slate-500">Loading orders…</p> : orders.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500">No orders yet. Place one from the <a href="/menu" className="text-brand-700 underline">menu</a>.</div>
      ) : (
        <ul className="space-y-4">
          {orders.map((o) => {
            const stepIdx = STEPS.findIndex((s) => s.key === o.status);
            const cancelled = o.status === 'CANCELLED';
            return (
              <li key={o.id} className={cn('card p-5', placedId === o.id && 'ring-2 ring-brand-500/60')}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-bold">{o.patient.fullName} <span className="text-slate-400 font-normal">· {o.patient.mrn}</span></p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {o.wardRoom}{o.bedNumber ? ` · Bed ${o.bedNumber}` : ''} · placed {fmtTime(o.placedAt)} by {o.placedBy?.fullName ?? 'staff'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={cn('badge', STATUS_BADGE[o.status] ?? 'bg-slate-100 text-slate-700')}>{o.status}</span>
                    <span className="text-lg font-extrabold text-brand-800 dark:text-brand-200">₹{Number(o.grandTotalInr).toFixed(0)}</span>
                  </div>
                </div>

                {/* items */}
                <div className="mt-3 flex flex-wrap gap-2">
                  {o.items.map((it, i) => (
                    <span key={i} className="text-xs rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-slate-600 dark:text-slate-300">
                      {it.nameSnapshot} × {it.quantity} · ₹{Number(it.lineTotalInr).toFixed(0)}
                    </span>
                  ))}
                </div>

                {/* timeline (not for cancelled) */}
                {!cancelled ? (
                  <ol className="mt-4 grid grid-cols-4" aria-label="Order progress">
                    {STEPS.map((s, i) => {
                      const done = i <= stepIdx;
                      return (
                        <li key={s.key} className="flex flex-col items-center gap-1">
                          <span className={cn('grid place-items-center w-9 h-9 rounded-full border-2 text-sm', done ? 'bg-brand-700 border-brand-700 text-white' : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-400')} aria-label={`${s.label} ${done ? 'done' : 'pending'}`}>
                            {s.icon}
                          </span>
                          <span className={cn('text-xs', done ? 'font-semibold text-brand-800 dark:text-brand-200' : 'text-slate-400')}>{s.label}</span>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <p className="mt-3 text-xs text-rose-600">This order was cancelled.</p>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-700">
                  <p className="text-xs text-slate-500">
                    ₹{Number(o.itemTotalInr).toFixed(0)} items · {Number(o.deliveryInr) === 0 ? 'free delivery' : `₹${Number(o.deliveryInr).toFixed(0)} delivery`} · GST ₹{Number(o.taxInr).toFixed(0)} · {o.paymentMethod} ({o.paymentStatus.toLowerCase()})
                  </p>
                  {!cancelled && o.status !== 'SERVED' ? (
                    <div className="flex gap-2">
                      <button onClick={() => cancel(o)} className="btn-ghost text-rose-600 text-sm py-1.5">Cancel</button>
                      <button onClick={() => advance(o)} className="btn-primary text-sm py-1.5">
                        {o.status === 'PLACED' ? 'Start preparing' : o.status === 'PREPARING' ? 'Mark ready' : 'Mark served'}
                      </button>
                </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
