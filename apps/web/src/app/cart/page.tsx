'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { useCart, hydrateCart } from '@/lib/cart';
import { cn } from '@/components/ui';

interface AdmissionDTO { id: string; patientId: string; patient: { fullName: string; mrn: string }; wardType: string; bedNumber: string | null }

const PAYMENTS = [
  { key: 'UPI', label: 'UPI', sub: 'PhonePe · GPay', icon: '🟣' },
  { key: 'CARD', label: 'Card', sub: 'Credit / Debit', icon: '💳' },
  { key: 'PAYTM', label: 'Paytm', sub: 'Wallet & Postpaid', icon: '🔵' },
  { key: 'COD', label: 'Pay on Delivery', sub: 'Cash at bedside', icon: '💵' },
] as const;

const DELIVERY_FEE = 20;
const FREE_OVER = 199;
const GST = 0.05;

export default function CartPage() {
  const router = useRouter();
  const lines = useCart((s) => s.lines);
  const setQty = useCart((s) => s.setQty);
  const clear = useCart((s) => s.clear);

  const [admissions, setAdmissions] = useState<AdmissionDTO[]>([]);
  const [admissionId, setAdmissionId] = useState('');
  const [wardRoom, setWardRoom] = useState('');
  const [bedNumber, setBedNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [pay, setPay] = useState<string>('UPI');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { hydrateCart(); }, []);

  // Active admissions for the patient selector (staff orders on behalf).
  useEffect(() => {
    api<AdmissionDTO[]>('/admissions?status=ADMITTED&pageSize=50').then((r) => {
      if (r.success && Array.isArray(r.data)) setAdmissions(r.data as AdmissionDTO[]);
    });
  }, []);

  const selectedAdmission = admissions.find((a) => a.id === admissionId);

  useEffect(() => {
    if (selectedAdmission) {
      setWardRoom((w) => w || `${selectedAdmission.wardType.replaceAll('_', ' ')} Ward`);
      setBedNumber((b) => b || selectedAdmission.bedNumber || '');
    }
  }, [selectedAdmission]);

  const totals = useMemo(() => {
    const itemTotal = lines.reduce((s, l) => s + l.qty * l.price, 0);
    const delivery = itemTotal === 0 || itemTotal > FREE_OVER ? 0 : DELIVERY_FEE;
    const tax = Math.round(itemTotal * GST * 100) / 100;
    const grand = Math.round((itemTotal + delivery + tax) * 100) / 100;
    return { itemTotal, delivery, tax, grand };
  }, [lines]);

  const placeOrder = async () => {
    setErr(null);
    if (!selectedAdmission) { setErr('Pick a patient (active admission) first.'); return; }
    if (!wardRoom.trim()) { setErr('Ward / room is required.'); return; }
    setBusy(true);
    try {
      const r = await api<{ id: string }>('/ordering/orders', {
        method: 'POST',
        body: JSON.stringify({
          patientId: selectedAdmission.patientId,
          admissionId: selectedAdmission.id,
          items: lines.map((l) => ({ menuItemId: l.menuItemId, quantity: l.qty })),
          paymentMethod: pay,
          wardRoom,
          bedNumber: bedNumber || undefined,
          notes: notes || undefined,
        }),
      });
      if (!r.success || !r.data) throw new ApiError(r.error?.code ?? 'INTERNAL', r.error?.message ?? 'Could not place order');
      clear();
      router.push(`/orders?placed=${r.data.id}`);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Could not place order');
    } finally { setBusy(false); }
  };

  if (lines.length === 0) {
    return (
      <div className="card p-10 text-center space-y-3">
        <p className="text-4xl">🛒</p>
        <h1 className="h2">Your cart is empty</h1>
        <p className="text-sm text-slate-500">Browse the diet guide and add meals for a patient.</p>
        <Link href="/menu" className="btn-primary">Go to menu</Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="h2">Checkout</h1>
      {err ? <p role="alert" className="text-sm text-rose-600 bg-rose-50 dark:bg-rose-950/40 rounded-xl px-3 py-2">{err}</p> : null}

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        {/* Left: cart + bill + delivery info */}
        <div className="space-y-4">
          <section className="card p-5">
            <p className="font-bold mb-3">Your Cart ({lines.reduce((s, l) => s + l.qty, 0)} items)</p>
            <ul className="space-y-3">
              {lines.map((l) => (
                <li key={l.menuItemId} className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={l.imageUrl ?? ''} alt="" className="w-16 h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{l.name}</p>
                    <p className="text-xs text-slate-500">{l.dietType} diet · ₹{l.price}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button aria-label={`Decrease ${l.name}`} onClick={() => setQty(l.menuItemId, l.qty - 1)} className="w-8 h-8 rounded-full border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold">−</button>
                    <span className="w-6 text-center text-sm font-semibold">{l.qty}</span>
                    <button aria-label={`Increase ${l.name}`} onClick={() => setQty(l.menuItemId, l.qty + 1)} className="w-8 h-8 rounded-full bg-brand-700 text-white hover:bg-brand-800 font-bold">+</button>
                  </div>
                  <p className="w-16 text-right text-sm font-bold">₹{(l.qty * l.price).toFixed(0)}</p>
                </li>
              ))}
            </ul>
            <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-700 space-y-1.5 text-sm">
              <div className="flex justify-between text-slate-600 dark:text-slate-300"><span>Item Total</span><span>₹{totals.itemTotal.toFixed(2)}</span></div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300"><span>Delivery Charges</span><span>{totals.delivery === 0 ? <span className="text-emerald-600 font-semibold">FREE</span> : `₹${totals.delivery.toFixed(2)}`}</span></div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300"><span>GST (5% food)</span><span>₹{totals.tax.toFixed(2)}</span></div>
              <div className="flex justify-between text-base font-bold pt-1"><span>Grand Total</span><span>₹{totals.grand.toFixed(2)}</span></div>
            </div>
            <p className="mt-2 text-xs text-slate-400">Free delivery over ₹199. The server re-prices every order from the live menu.</p>
          </section>

          <section className="card p-5 space-y-3">
            <p className="font-bold">Patient / Delivery Info</p>
            <div>
              <label className="label" htmlFor="patient">Patient (active admission)</label>
              <select id="patient" className="input" value={admissionId} onChange={(e) => setAdmissionId(e.target.value)}>
                <option value="">Select patient…</option>
                {admissions.map((a) => (
                  <option key={a.id} value={a.id}>{a.patient.fullName} · {a.patient.mrn} · {a.wardType.replaceAll('_', ' ')}{a.bedNumber ? ` / ${a.bedNumber}` : ''}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label" htmlFor="ward">Ward / Room</label><input id="ward" className="input" value={wardRoom} onChange={(e) => setWardRoom(e.target.value)} placeholder="General Ward A" /></div>
              <div><label className="label" htmlFor="bed">Bed Number</label><input id="bed" className="input" value={bedNumber} onChange={(e) => setBedNumber(e.target.value)} placeholder="G-12" /></div>
            </div>
            <div><label className="label" htmlFor="notes">Kitchen notes (allergies, texture)</label><textarea id="notes" className="input min-h-16" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="No added sugar; soft texture" /></div>
          </section>
        </div>

        {/* Right: payment */}
        <section className="card p-5 space-y-4">
          <p className="font-bold flex items-center gap-2">🔒 Secure Payment Options</p>
          <div className="grid grid-cols-2 gap-3">
            {PAYMENTS.map((p) => (
              <button key={p.key} onClick={() => setPay(p.key)} className={cn('tile', pay === p.key ? 'tile-on' : 'tile-off')} aria-pressed={pay === p.key}>
                <span className="text-2xl" aria-hidden>{p.icon}</span>
                <span className="text-sm font-semibold">{p.label}</span>
                <span className="text-xs text-slate-500">{p.sub}</span>
              </button>
            ))}
          </div>
          <button onClick={placeOrder} disabled={busy} className="btn-primary w-full justify-center text-base py-3">
            {busy ? 'Placing order…' : `Pay Now · ₹${totals.grand.toFixed(2)}`}
          </button>
          <Link href="/menu" className="btn-ghost w-full justify-center">Continue adding food</Link>
          <p className="text-xs text-slate-400 text-center">Payments are recorded in demo mode — no gateway is charged. Totals are computed server-side.</p>
        </section>
      </div>
    </div>
  );
}
