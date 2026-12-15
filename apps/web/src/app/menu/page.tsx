'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuthStore } from '@/lib/auth-store';
import { useCart, hydrateCart, cartCount } from '@/lib/cart';
import { cn } from '@/components/ui';
import useQueryLike from '@/hooks/use-query';

interface MenuItemDTO {
  id: string; name: string; description: string; dietType: string;
  priceInr: string; caloriesKcal: number; proteinG: number; carbsG: number;
  fatG: number; fiberG: number; sodiumMg: number; allergens: string[];
  tags: string[]; imageUrl: string | null; prepMinutes: number;
}

const CHIPS = [
  { key: 'ALL', label: 'All' },
  { key: 'NORMAL', label: 'Normal Diet' },
  { key: 'LIQUID', label: 'Liquid Diet' },
  { key: 'BLAND', label: 'Bland Diet' },
  { key: 'THERAPEUTIC', label: 'Therapeutic Diet' },
  { key: 'SPECIAL', label: 'Special (High Protein)' },
] as const;

/** Macro bar colors per reference (protein green, carbs blue, fat red). */
const MACRO_COLOR = { protein: '#3e7c4f', carbs: '#5ba3d9', fat: '#d96b6b' } as const;

export default function MenuPage() {
  const user = useAuthStore((s) => s.user);
  const [chip, setChip] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<MenuItemDTO | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const cartLines = useCart((s) => s.lines);
  const addToCart = useCart((s) => s.add);

  useEffect(() => { hydrateCart(); }, []);

  const { data, loading, error } = useQueryLike<MenuItemDTO[]>(`/ordering/menu?dietType=${chip}${search ? `&search=${encodeURIComponent(search)}` : ''}`);
  const items = data ?? [];
  const current: MenuItemDTO | null = useMemo(() => selected ?? items[0] ?? null, [selected, items]);

  const add = (m: MenuItemDTO, qty = 1) => {
    addToCart({ menuItemId: m.id, name: m.name, price: Number(m.priceInr), imageUrl: m.imageUrl, dietType: m.dietType }, qty);
    setFlash(`Added ${m.name.trim()} × ${qty}`);
    setTimeout(() => setFlash(null), 2200);
  };

  return (
    <div className="space-y-4">
      {/* Header row: greeting + cart pill */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="h2">Patient Diet Guide</h1>
          <p className="text-sm text-slate-500 mt-0.5">Dietitian-approved meals · {user?.fullName?.split(' ')[0] ?? 'Staff'}’s shift</p>
        </div>
        <Link href="/cart" className="relative inline-flex items-center gap-2 rounded-xl bg-brand-700 text-white px-4 py-2.5 font-semibold hover:bg-brand-800 transition">
          🛒 Cart
          <span className="absolute -top-2 -right-2 min-w-6 h-6 px-1.5 grid place-items-center rounded-full bg-white text-brand-800 text-xs font-bold border-2 border-brand-700">
            {cartLines.reduce((s, l) => s + l.qty, 0)}
          </span>
        </Link>
      </div>

      {/* Filter chips */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="tablist" aria-label="Diet type filter">
        {CHIPS.map((c) => (
          <button key={c.key} role="tab" aria-selected={chip === c.key} onClick={() => { setChip(c.key); setSelected(null); }} className={cn('chip', chip === c.key ? 'chip-on' : 'chip-off')}>
            {c.label}
          </button>
        ))}
      </div>

      <div className="grid lg:grid-cols-[260px_minmax(0,1fr)_320px] gap-4 items-start">
        {/* Sidebar */}
        <aside className="space-y-4">
          <div className="card p-4">
            <p className="text-sm font-bold">Personalized Diet Summary</p>
            <ul className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <li>• Filter by the diet type on the patient&apos;s plan (chips above)</li>
              <li>• Check the allergy note before adding — allergens show on each dish</li>
              <li>• Kitchen confirms every order against the active diet plan</li>
            </ul>
          </div>
          <div className="card p-4 bg-brand-50 dark:bg-brand-950/30 border-brand-200/60">
            <p className="text-sm font-bold text-brand-800 dark:text-brand-200">Eat Healthy, Heal Better.</p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Meals are prepared fresh in the hospital cloud kitchen under dietitian supervision.</p>
          </div>
          <div className="hidden lg:grid grid-cols-3 gap-2">
            {items.slice(0, 6).map((m) => (
              <button key={m.id} onClick={() => setSelected(m)} className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 hover:ring-2 hover:ring-brand-500 transition">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.imageUrl ?? ''} alt="" className="w-full h-14 object-cover" loading="lazy" />
              </button>
            ))}
          </div>
        </aside>

        {/* Card grid */}
        <section>
          {loading ? <p className="text-sm text-slate-500">Loading menu…</p> :
           error ? <p className="text-sm text-rose-600">{error}</p> :
           items.length === 0 ? <p className="card p-6 text-sm text-slate-500">No dishes in this category right now.</p> : (
            <div className="grid sm:grid-cols-2 gap-4">
              {items.map((m) => (
                <article key={m.id} className="card overflow-hidden flex flex-col">
                  <button onClick={() => setSelected(m)} className="text-left" aria-label={`View ${m.name}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={m.imageUrl ?? ''} alt={m.name} className="w-full h-36 object-cover" loading="lazy" />
                  </button>
                  <div className="p-4 flex-1 flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold leading-tight">{m.name}</h3>
                      <p className="font-bold whitespace-nowrap">₹{Number(m.priceInr).toFixed(0)}</p>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">{m.description}</p>
                    <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                      <p className="text-xs text-slate-500">{m.caloriesKcal} kcal · {m.prepMinutes} min</p>
                      <button onClick={() => add(m)} className="rounded-xl bg-brand-700 text-white text-sm font-semibold px-4 py-2 hover:bg-brand-800 transition">Add to Cart</button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Detail panel */}
        <aside className="lg:sticky lg:top-20">
          {current ? (
            <div className="card overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={current.imageUrl ?? ''} alt={current.name} className="w-full h-40 object-cover" />
              <div className="p-5 space-y-4">
                <div>
                  <h2 className="text-lg font-bold leading-tight">{current.name}</h2>
                  <p className="text-xs text-slate-500 mt-1">{current.description}</p>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <span className="badge bg-brand-100 text-brand-800">{current.dietType} diet</span>
                  <span className="badge bg-slate-100 text-slate-600">{current.prepMinutes} min prep</span>
                  {current.allergens.length ? <span className="badge bg-rose-50 text-rose-700">Allergens: {current.allergens.join(', ')}</span> : <span className="badge bg-emerald-50 text-emerald-700">No declared allergens</span>}
                  <span className="badge bg-slate-100 text-slate-600">Fiber {current.fiberG}g · Na {current.sodiumMg}mg</span>
                </div>
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Nutrition (per serving)</p>
                  {([
                    ['Protein', current.proteinG, MACRO_COLOR.protein, `${current.proteinG}g`],
                    ['Carbs', current.carbsG, MACRO_COLOR.carbs, `${current.carbsG}g`],
                    ['Fat', current.fatG, MACRO_COLOR.fat, `${current.fatG}g`],
                  ] as const).map(([label, value, color, text]) => {
                    const pct = Math.min(100, (value / 60) * 100);
                    return (
                      <div key={label} className="grid grid-cols-[64px_1fr_44px] items-center gap-2">
                        <span className="text-xs text-slate-500">{label}</span>
                        <span className="macro"><i style={{ width: `${pct}%`, background: color }} /></span>
                        <span className="text-xs text-right font-medium">{text}</span>
                      </div>
                    );
                  })}
                  <p className="text-xs text-slate-400">Energy: {current.caloriesKcal} kcal per serving</p>
                </div>
                <div className="flex items-center justify-between gap-3 pt-1">
                  <p className="text-2xl font-extrabold text-brand-800 dark:text-brand-200">₹{Number(current.priceInr).toFixed(0)}</p>
                  <button onClick={() => add(current)} className="btn-primary">Add to Cart</button>
                </div>
              </div>
            </div>
          ) : (
            <div className="card p-6 text-sm text-slate-500">Select a dish to see details.</div>
          )}
        </aside>
      </div>

      {/* Added flash */}
      {flash ? (
        <div role="status" className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-full bg-slate-900 text-white text-sm px-5 py-2.5 shadow-lg dark:bg-white dark:text-slate-900">
          ✓ {flash} · <Link href="/cart" className="underline underline-offset-2">Go to cart</Link>
        </div>
      ) : null}
    </div>
  );
}
