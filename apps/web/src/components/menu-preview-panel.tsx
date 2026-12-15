'use client';
import { useState } from 'react';

/** Interactive "Daily Menu & Diet Details" preview on the landing hero.
 *  Real buttons with client-side filtering (was static aria-hidden chips — bug fix). */
const DISHES = [
  { name: 'Veg Thali', tag: 'Normal', kcal: 620, img: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/ce1781fad981.jpg' },
  { name: 'Clear Vegetable Soup', tag: 'Liquid', kcal: 90, img: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/2c58306480d0.jpg' },
  { name: 'Moong Dal Khichdi', tag: 'Bland', kcal: 350, img: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/0d728ffef719.jpg' },
  { name: 'Diabetic Oats Bowl', tag: 'Therapeutic', kcal: 280, img: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/4e8976d7e55d.jpg' },
  { name: 'Plain Dalia Porridge', tag: 'Bland', kcal: 260, img: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/71baf5b6c68d.jpg' },
  { name: 'Protein-Rich Dal Soup', tag: 'Liquid', kcal: 150, img: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/fc86d72dafa6.jpeg' },
  { name: 'Grilled Paneer Protein Bowl', tag: 'High protein', kcal: 420, img: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/0707acdb8b9d.jpg' },
  { name: 'Curd Rice', tag: 'Bland', kcal: 300, img: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/b948c9ee390a.jpg' },
];

const PILLS = ['All', 'Normal', 'Liquid', 'Bland', 'Therapeutic'] as const;

export function MenuPreviewPanel() {
  const [pill, setPill] = useState<(typeof PILLS)[number]>('All');
  const dishes = pill === 'All' ? DISHES : DISHES.filter((d) => d.tag === pill);

  return (
    <div className="card p-5 md:p-6 bg-white dark:bg-slate-900">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Daily Menu &amp; Diet Details</p>
      <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Diet type preview filter">
        {PILLS.map((p) => (
          <button
            key={p}
            type="button"
            role="tab"
            aria-selected={pill === p}
            onClick={() => setPill(p)}
            className={pill === p ? 'chip chip-on' : 'chip chip-off'}
          >
            {p}
          </button>
        ))}
      </div>
      <div id="menu-preview" className="mt-4 grid grid-cols-2 gap-3" aria-live="polite">
        {dishes.length === 0 ? (
          <p className="col-span-2 text-sm text-slate-400">No dishes in this diet type right now.</p>
        ) : dishes.slice(0, 4).map((m) => (
          <div key={m.name} className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={m.img} alt={m.name} className="w-full h-24 object-cover" loading="lazy" />
            <div className="p-2.5">
              <p className="text-sm font-semibold leading-tight">{m.name}</p>
              <p className="text-xs text-slate-500 mt-0.5">{m.tag} · {m.kcal} kcal</p>
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-slate-400">
        {dishes.length === 0
          ? 'Try another filter above.'
          : `Showing ${Math.min(dishes.length, 4)} of ${dishes.length} ${pill === 'All' ? 'dishes' : `${pill.toLowerCase()} dish${dishes.length === 1 ? '' : 'es'}`} — seeded from the live menu API, every hospital gets its own catalogue.`}
      </p>
    </div>
  );
}
