/**
 * Kitchen seed — menu catalogue (18 dishes across 5 diet types) for both
 * hospitals, plus sample orders in each status for the tracking demo.
 * Idempotent: upserts by (hospitalId, name). Run after the base seed.
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Real photos fetched via image-search (OSS-hosted, stable URLs).
const IMG = {
  khichdi: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/0d728ffef719.jpg',
  porridge: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/71baf5b6c68d.jpg',
  curdRice: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/b948c9ee390a.jpg',
  soup: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/2c58306480d0.jpg',
  dalSoup: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/fc86d72dafa6.jpeg',
  coconutWater: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/7dee878b406e.jpg',
  thali: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/ce1781fad981.jpg',
  dalRoti: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/f15c7658ece1.jpg',
  vegPulao: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/6ac805df5e5c.jpg',
  oats: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/4e8976d7e55d.jpg',
  methiParatha: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/2d56218add26.jpg',
  saladBowl: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/eb4e1b5d9413.jpg',
  paneer: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/0707acdb8b9d.jpg',
  paneerSalad: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/3539ea3b5466.jpg',
  dalKhichdi: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/db9e4ea05c7e.jpg',
  moong: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/0936dac08dcc.jpg',
  moongSoup: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/b6827dc9fdf4.jpg',
  eggBhurji: 'https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/cef4f3b9e25b.jpg',
};

type Dish = {
  name: string; description: string; dietType: string; price: number;
  kcal: number; protein: number; carbs: number; fat: number; fiber: number; sodium: number;
  allergens: string[]; tags: string[]; img: string; prep: number;
};

const DISHES: Dish[] = [
  // NORMAL — regular hospital diet
  { name: ' Veg Thali (Roti, Dal, Sabzi, Rice)', description: 'Balanced Indian thali: 2 roti, yellow dal, seasonal sabzi, steamed rice, salad. Cooked in minimal oil.', dietType: 'NORMAL', price: 180, kcal: 620, protein: 24, carbs: 92, fat: 16, fiber: 9, sodium: 480, allergens: ['gluten'], tags: ['balanced'], img: IMG.thali, prep: 25 },
  { name: 'Dal Roti Combo', description: 'Two whole-wheat rotis with protein-rich dal tadka and a side of cucumber raita.', dietType: 'NORMAL', price: 120, kcal: 410, protein: 18, carbs: 62, fat: 10, fiber: 7, sodium: 390, allergens: ['gluten', 'milk'], tags: ['high-fiber'], img: IMG.dalRoti, prep: 20 },
  { name: 'Vegetable Pulao', description: 'Long-grain rice cooked with mixed vegetables and mild whole spices, ghee tempered.', dietType: 'NORMAL', price: 140, kcal: 480, protein: 12, carbs: 78, fat: 14, fiber: 6, sodium: 420, allergens: [], tags: ['comfort'], img: IMG.vegPulao, prep: 30 },
  // BLAND — soft, low-spice, easy digestion
  { name: 'Moong Dal Khichdi', description: 'Soft-cooked rice and moong dal khichdi with a touch of ghee. Gentle on the stomach, post-op friendly.', dietType: 'BLAND', price: 110, kcal: 350, protein: 16, carbs: 58, fat: 8, fiber: 5, sodium: 260, allergens: [], tags: ['easy-digest', 'post-op'], img: IMG.khichdi, prep: 25 },
  { name: 'Plain Dalia Porridge', description: 'Broken wheat porridge cooked soft with a pinch of salt. Ideal for recovering GI cases.', dietType: 'BLAND', price: 90, kcal: 260, protein: 9, carbs: 48, fat: 5, fiber: 7, sodium: 200, allergens: ['gluten'], tags: ['easy-digest'], img: IMG.porridge, prep: 20 },
  { name: 'Curd Rice', description: 'Cooling curd rice tempered with mustard and curry leaves. Probiotic-friendly, gut-soothing.', dietType: 'BLAND', price: 100, kcal: 300, protein: 11, carbs: 52, fat: 7, fiber: 3, sodium: 350, allergens: ['milk'], tags: ['probiotic'], img: IMG.curdRice, prep: 15 },
  // LIQUID — clear soups and drinks
  { name: 'Clear Vegetable Soup', description: 'Strained clear soup from carrot, beans and coriander. Low residue, hydrating.', dietType: 'LIQUID', price: 80, kcal: 90, protein: 4, carbs: 14, fat: 2, fiber: 1, sodium: 380, allergens: [], tags: ['low-residue'], img: IMG.soup, prep: 15 },
  { name: 'Protein-Rich Dal Soup', description: 'Thin moong dal soup with cumin. 8g protein per serving for surgical recovery.', dietType: 'LIQUID', price: 95, kcal: 150, protein: 8, carbs: 20, fat: 3, fiber: 2, sodium: 340, allergens: [], tags: ['high-protein'], img: IMG.dalSoup, prep: 15 },
  { name: 'Tender Coconut Water', description: 'Natural tender coconut water, served chilled. Electrolytes without added sugar.', dietType: 'LIQUID', price: 60, kcal: 45, protein: 1, carbs: 10, fat: 0, fiber: 0, sodium: 25, allergens: [], tags: ['electrolyte'], img: IMG.coconutWater, prep: 5 },
  // THERAPEUTIC — condition-targeted
  { name: 'Diabetic-Friendly Oats Bowl', description: 'Steel-cut oats with fenugreek water base, no added sugar. Slow-release carbs for glucose control.', dietType: 'THERAPEUTIC', price: 130, kcal: 280, protein: 11, carbs: 42, fat: 7, fiber: 8, sodium: 210, allergens: ['gluten'], tags: ['diabetic-friendly', 'low-GI'], img: IMG.oats, prep: 15 },
  { name: 'Methi Paratha (Low GI)', description: 'Fenugreek-stuffed whole-wheat paratha with minimal oil; pairs well with sugar-free raita.', dietType: 'THERAPEUTIC', price: 115, kcal: 320, protein: 12, carbs: 46, fat: 9, fiber: 9, sodium: 300, allergens: ['gluten', 'milk'], tags: ['diabetic-friendly'], img: IMG.methiParatha, prep: 20 },
  { name: 'Renal-Care Low Potassium Salad', description: 'Leached-vegetable salad with olive oil dressing, portion-controlled potassium and phosphorus.', dietType: 'THERAPEUTIC', price: 125, kcal: 180, protein: 5, carbs: 22, fat: 9, fiber: 5, sodium: 140, allergens: [], tags: ['renal-friendly'], img: IMG.saladBowl, prep: 15 },
  // SPECIAL — high-protein recovery line
  { name: 'Grilled Paneer Protein Bowl', description: '200g grilled paneer with herbs and charred vegetables. 28g protein for wound healing.', dietType: 'SPECIAL', price: 220, kcal: 420, protein: 28, carbs: 18, fat: 24, fiber: 6, sodium: 380, allergens: ['milk'], tags: ['high-protein', 'recovery'], img: IMG.paneer, prep: 25 },
  { name: 'Paneer Salad Plate', description: 'Cubes of fresh paneer over greens with lemon-olive oil dressing.', dietType: 'SPECIAL', price: 190, kcal: 340, protein: 22, carbs: 12, fat: 20, fiber: 5, sodium: 320, allergens: ['milk'], tags: ['high-protein'], img: IMG.paneerSalad, prep: 15 },
  { name: 'High-Protein Dal Khichdi', description: 'Triple-dal khichdi (moong, masoor, tur) with extra protein for post-surgical recovery.', dietType: 'SPECIAL', price: 160, kcal: 390, protein: 24, carbs: 56, fat: 9, fiber: 10, sodium: 290, allergens: [], tags: ['high-protein', 'easy-digest'], img: IMG.dalKhichdi, prep: 30 },
  { name: 'Sprouted Moong Bowl', description: 'Steamed sprouted moong with lemon and pepper, rich in plant protein and fiber.', dietType: 'SPECIAL', price: 105, kcal: 220, protein: 15, carbs: 34, fat: 4, fiber: 9, sodium: 180, allergens: [], tags: ['high-protein', 'vegan'], img: IMG.moong, prep: 15 },
  { name: 'Moong Soup (Protein)', description: 'Thick moong dal soup fortified with skim milk protein. 12g protein per bowl.', dietType: 'SPECIAL', price: 110, kcal: 200, protein: 12, carbs: 26, fat: 4, fiber: 5, sodium: 350, allergens: ['milk'], tags: ['high-protein'], img: IMG.moongSoup, prep: 15 },
  { name: 'Egg Bhurji (Soft)', description: 'Soft-scrambled egg bhurji with minimal spice, served with 2 toast fingers. High protein, gentle spice.', dietType: 'SPECIAL', price: 125, kcal: 330, protein: 19, carbs: 26, fat: 17, fiber: 3, sodium: 430, allergens: ['egg', 'gluten'], tags: ['high-protein'], img: IMG.eggBhurji, prep: 15 },
];

export async function main() {
  const hospitals = await prisma.hospital.findMany();
  if (!hospitals.length) throw new Error('No hospitals found. Run the base seed first.');

  for (const h of hospitals) {
    for (const d of DISHES) {
      const name = d.name.trimStart();
      const existing = await prisma.menuItem.findUnique({ where: { hospitalId_name: { hospitalId: h.id, name } } });
      const data = {
        description: d.description, dietType: d.dietType, priceInr: d.price,
        caloriesKcal: d.kcal, proteinG: d.protein, carbsG: d.carbs, fatG: d.fat,
        fiberG: d.fiber, sodiumMg: d.sodium, allergens: d.allergens, tags: d.tags,
        imageUrl: d.img, prepMinutes: d.prep, isAvailable: true,
      };
      if (existing) {
        await prisma.menuItem.update({ where: { id: existing.id }, data });
      } else {
        await prisma.menuItem.create({ data: { hospitalId: h.id, name, ...data } });
      }
    }
    console.log(`Kitchen: ${DISHES.length} menu items ready for ${h.code}`);
  }

  // Sample orders for the tracking view — one in each status (Apollo only).
  const apollo = hospitals.find((h) => h.code === 'APOLLO-NGP');
  if (apollo) {
    const patients = await prisma.patient.findMany({ where: { hospitalId: apollo.id }, take: 4, orderBy: { mrn: 'asc' } });
    const menu = await prisma.menuItem.findMany({ where: { hospitalId: apollo.id, dietType: { in: ['BLAND', 'NORMAL'] } } });
    const dietitian = await prisma.user.findFirst({ where: { hospitalId: apollo.id, role: 'DIETITIAN' } });
    if (patients.length >= 4 && menu.length >= 4 && dietitian) {
      const mk = (items: { idx: number; qty: number }[]) => {
        let itemTotal = 0;
        const lines = items.map(({ idx, qty }) => {
          const m = menu[idx % menu.length];
          const line = Number(m.priceInr) * qty;
          itemTotal += line;
          return { menuItemId: m.id, nameSnapshot: m.name, unitPriceInr: m.priceInr, quantity: qty, lineTotalInr: line, caloriesKcal: m.caloriesKcal * qty, proteinG: m.proteinG * qty, carbsG: m.carbsG * qty, fatG: m.fatG * qty };
        });
        itemTotal = Math.round(itemTotal * 100) / 100;
        const delivery = itemTotal > 199 ? 0 : 20;
        const tax = Math.round(itemTotal * 0.05 * 100) / 100;
        return { lines, itemTotal, delivery, tax, grandTotal: Math.round((itemTotal + delivery + tax) * 100) / 100 };
      };

      const samples: { patientIdx: number; items: { idx: number; qty: number }[]; status: string; payMethod: string; ward: string; bed: string; hoursAgo: number }[] = [
        { patientIdx: 0, items: [{ idx: 3, qty: 1 }, { idx: 6, qty: 1 }], status: 'PLACED', payMethod: 'UPI', ward: 'General Ward A', bed: 'G-12', hoursAgo: 0.3 },
        { patientIdx: 1, items: [{ idx: 0, qty: 2 }], status: 'PREPARING', payMethod: 'CARD', ward: 'Private Room 204', bed: 'P-204', hoursAgo: 1.2 },
        { patientIdx: 2, items: [{ idx: 9, qty: 1 }, { idx: 4, qty: 1 }], status: 'READY', payMethod: 'PAYTM', ward: 'Semi-Private 12', bed: 'SP-12', hoursAgo: 2.1 },
        { patientIdx: 3, items: [{ idx: 1, qty: 1 }], status: 'SERVED', payMethod: 'UPI', ward: 'ICU Bay 3', bed: 'ICU-3', hoursAgo: 3.5 },
      ];
      const existingOrders = await prisma.patientOrder.count({ where: { hospitalId: apollo.id } });
      if (existingOrders === 0) {
        for (const s of samples) {
          const p = patients[s.patientIdx % patients.length];
          const { lines, itemTotal, delivery, tax, grandTotal } = mk(s.items);
          const placedAt = new Date(Date.now() - s.hoursAgo * 3600_000);
          await prisma.patientOrder.create({
            data: {
              hospitalId: apollo.id, patientId: p.id, placedById: dietitian.id,
              status: s.status, paymentMethod: s.payMethod, paymentStatus: 'PAID',
              itemTotalInr: itemTotal, deliveryInr: delivery, taxInr: tax, grandTotalInr: grandTotal,
              wardRoom: s.ward, bedNumber: s.bed,
              placedAt,
              ...(s.status === 'READY' ? { readyAt: new Date(placedAt.getTime() + 35 * 60_000) } : {}),
              ...(s.status === 'SERVED' ? { readyAt: new Date(placedAt.getTime() + 30 * 60_000), servedAt: new Date(placedAt.getTime() + 55 * 60_000) } : {}),
              items: { create: lines },
            },
          });
        }
        console.log(`Kitchen: 4 sample orders seeded (one per status) for ${apollo.code}`);
      }
    }
  }

  console.log('Kitchen seed completed.');
}

// Run standalone only when invoked directly (npm run seed:kitchen); when
// imported from main.ts this module must NOT self-invoke (double-seed bug).
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
}
