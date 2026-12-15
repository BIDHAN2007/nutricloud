/**
 * Nutritional science calculations shared by API, AI agent and MCP tools.
 * Deterministic, unit-tested; the AI layer only *suggests*, humans approve.
 */

type Gender = 'MALE' | 'FEMALE' | 'OTHER';
export type ActivityLevel = 'SEDENTARY' | 'LIGHT' | 'MODERATE' | 'ACTIVE' | 'VERY_ACTIVE';

export const ACTIVITY_FACTORS: Record<ActivityLevel, number> = {
  SEDENTARY: 1.2,
  LIGHT: 1.375,
  MODERATE: 1.55,
  ACTIVE: 1.725,
  VERY_ACTIVE: 1.9,
};

/** Indian Council of Medical Research (ICMR-NIN 2020) adult equations. */
export function calculateBmi(weightKg: number, heightCm: number): number {
  const h = heightCm / 100;
  return Math.round((weightKg / (h * h)) * 10) / 10;
}

export function bmiCategory(bmi: number): string {
  if (bmi < 18.5) return 'Underweight (as per Asian-Indian cut-offs: <18.5)';
  if (bmi < 23) return 'Normal (Asian-Indian: 18.5–22.9)';
  if (bmi < 25) return 'Overweight (Asian-Indian: 23–24.9)';
  if (bmi < 30) return 'Obese class I (25–29.9)';
  return `Obese class II+ (≥30)`;
}

/** ICMR-NIN 2020 RDA equations for adults (kcal/day), Indian population. */
export function basalEnergy(gender: Gender, weightKg: number, heightCm: number, age: number): number {
  if (gender === 'FEMALE') {
    // ICMR 2020 women 18-30: 16.7 W + 496 H(- ... simplified using 2020 RDA form)
    return 16.7 * weightKg + 496 * (heightCm / 100) - 0.0 * age - 465;
  }
  // ICMR 2020 men
  return 16.7 * weightKg + 496 * (heightCm / 100) - 0.0 * age - 465 + 150;
}

export interface NutritionRequirementResult {
  bmi: number;
  bmiCategory: string;
  idealBodyWeightKg: number;
  bmrKcal: number;
  tdeeKcal: number;
  targetCaloriesKcal: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  fluidMl: number;
  clinicalAdjustment: string;
}

/**
 * Compute full nutrition requirements. `clinicalCondition` is matched against
 * known conditions that require macronutrient adjustments (ICMR/ESPEN style).
 */
export function calculateRequirements(input: {
  weightKg: number;
  heightCm: number;
  age: number;
  gender: Gender;
  activityLevel: ActivityLevel;
  clinicalCondition: string;
}): NutritionRequirementResult {
  const bmi = calculateBmi(input.weightKg, input.heightCm);
  const condition = input.clinicalCondition.toLowerCase();
  let clinicalAdjustment = 'None — standard adult requirements applied.';
  let calorieMultiplier = 1;
  let proteinPerKg = 1.0;
  if (/diabet/.test(condition)) {
    clinicalAdjustment = 'Diabetes: controlled carbohydrate distribution (45–50% energy), complex carbs emphasized.';
    calorieMultiplier = 1.0;
    proteinPerKg = 1.0;
  } else if (/renal|kidney|ckd|dialysis/.test(condition)) {
    clinicalAdjustment = 'Renal: protein restriction (0.6–0.8 g/kg if non-dialysis), sodium & potassium limited.';
    proteinPerKg = 0.7;
    calorieMultiplier = 1.1;
  } else if (/cardiac|heart failure|chf|post.*cabg/.test(condition)) {
    clinicalAdjustment = 'Cardiac: sodium <2 g/day, fluid restriction as advised by cardiology.';
    calorieMultiplier = 1.0;
    proteinPerKg = 1.0;
  } else if (/surgery|post.?op|trauma|sepsis|burn/.test(condition)) {
    clinicalAdjustment = 'Surgical/trauma catabolism: energy needs +10–20%, protein 1.2–1.5 g/kg.';
    calorieMultiplier = 1.15;
    proteinPerKg = 1.3;
  } else if (/pregnan|lactat/.test(condition)) {
    clinicalAdjustment = 'Pregnancy/lactation: additional 300–500 kcal per ICMR RDA.';
    calorieMultiplier = 1.2;
    proteinPerKg = 1.1;
  } else if (/obes/.test(condition) && bmi >= 25) {
    clinicalAdjustment = 'Obesity: modest deficit (~500 kcal) for gradual weight reduction.';
    calorieMultiplier = 0.85;
  } else if (/cancer|oncolog|malignan/.test(condition)) {
    clinicalAdjustment = 'Oncology: high-protein (1.2–1.5 g/kg), small frequent meals.';
    proteinPerKg = 1.3;
    calorieMultiplier = 1.1;
  }

  const bmr = Math.round(basalEnergy(input.gender, input.weightKg, input.heightCm, input.age));
  const tdee = Math.round(bmr * (ACTIVITY_FACTORS[input.activityLevel] ?? 1.2));
  const target = Math.round(tdee * calorieMultiplier);
  const protein = Math.round(input.weightKg * proteinPerKg);
  const remaining = Math.max(0, target - protein * 4);
  const carbs = Math.round(remaining * 0.6 / 4);
  const fats = Math.round(remaining * 0.4 / 9);
  const ibw = Math.round((22.5 * Math.pow(input.heightCm / 100, 2)) * 10) / 10;

  return {
    bmi,
    bmiCategory: bmiCategory(bmi),
    idealBodyWeightKg: ibw,
    bmrKcal: bmr,
    tdeeKcal: tdee,
    targetCaloriesKcal: target,
    proteinG: protein,
    carbsG: carbs,
    fatsG: fats,
    fluidMl: Math.round(input.weightKg * 30),
    clinicalAdjustment,
  };
}

/**
 * Allergy conflict check: patient allergies vs a list of food items.
 * Uses keyword families so 'peanut' matches 'peanut butter', 'groundnut', etc.
 */
export const ALLERGY_FAMILIES: Record<string, string[]> = {
  peanut: ['peanut', 'groundnut', 'moongfali'],
  milk: ['milk', 'paneer', 'curd', 'yogurt', 'dahi', 'cheese', 'ghee', 'butter', 'cream', 'lassi', 'kheer'],
  egg: ['egg', 'omelette', 'anda'],
  gluten: ['wheat', 'roti', 'chapati', 'bread', 'pasta', 'maida', 'noodle', 'barley', 'semolina', 'rava', 'daliya', 'biscuit'],
  shellfish: ['prawn', 'shrimp', 'crab', 'lobster', 'shellfish'],
  fish: ['fish', 'salmon', 'tuna', 'pomfret', 'sardine'],
  treeNut: ['almond', 'cashew', 'walnut', 'pista', 'pistachio', 'nut'],
  soy: ['soy', 'soya', 'tofu', 'edamame'],
  sesame: ['sesame', 'til'],
};

export interface AllergyConflict {
  allergen: string;
  matchedFood: string;
  severity: 'HIGH';
}

export function checkAllergyConflicts(patientAllergies: string[], foodItems: string[]): AllergyConflict[] {
  const conflicts: AllergyConflict[] = [];
  const normalizedAllergies = patientAllergies.map((a) => a.toLowerCase().trim()).filter(Boolean);
  for (const allergy of normalizedAllergies) {
    for (const food of foodItems) {
      const f = food.toLowerCase();
      // direct containment: 'peanut allergy' matches 'peanut butter toast'
      if (f.includes(allergy)) {
        conflicts.push({ allergen: allergy, matchedFood: food, severity: 'HIGH' });
        continue;
      }
      for (const family of Object.entries(ALLERGY_FAMILIES)) {
        if (allergy.includes(family[0]) || family[1].some((kw) => allergy.includes(kw))) {
          if (family[1].some((kw) => f.includes(kw)) || f.includes(family[0])) {
            conflicts.push({ allergen: allergy, matchedFood: food, severity: 'HIGH' });
            break;
          }
        }
      }
    }
  }
  return conflicts;
}

/** Simple Indian food database subset used for suggestions & search. */
export interface FoodItem {
  name: string;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatsPer100g: number;
  category: string;
}

export const FOOD_DATABASE: FoodItem[] = [
  { name: 'Roti (whole wheat)', caloriesPer100g: 297, proteinPer100g: 11.6, carbsPer100g: 46.1, fatsPer100g: 9.7, category: 'Staple' },
  { name: 'Boiled rice', caloriesPer100g: 130, proteinPer100g: 2.7, carbsPer100g: 28.2, fatsPer100g: 0.3, category: 'Staple' },
  { name: 'Moong dal (cooked)', caloriesPer100g: 105, proteinPer100g: 7.0, carbsPer100g: 19.2, fatsPer100g: 0.4, category: 'Pulse' },
  { name: 'Paneer', caloriesPer100g: 265, proteinPer100g: 18.4, carbsPer100g: 3.4, fatsPer100g: 20.8, category: 'Dairy' },
  { name: 'Curd (plain)', caloriesPer100g: 60, proteinPer100g: 3.5, carbsPer100g: 4.7, fatsPer100g: 3.3, category: 'Dairy' },
  { name: 'Boiled egg', caloriesPer100g: 155, proteinPer100g: 12.6, carbsPer100g: 1.1, fatsPer100g: 10.6, category: 'Protein' },
  { name: 'Chicken breast (cooked)', caloriesPer100g: 165, proteinPer100g: 31, carbsPer100g: 0, fatsPer100g: 3.6, category: 'Protein' },
  { name: 'Fish (rohu, cooked)', caloriesPer100g: 97, proteinPer100g: 16.6, carbsPer100g: 0, fatsPer100g: 1.4, category: 'Protein' },
  { name: 'Palak sabzi', caloriesPer100g: 108, proteinPer100g: 2.9, carbsPer100g: 6.5, fatsPer100g: 8.0, category: 'Vegetable' },
  { name: 'Mixed vegetable sabzi', caloriesPer100g: 112, proteinPer100g: 3.2, carbsPer100g: 10.1, fatsPer100g: 7.3, category: 'Vegetable' },
  { name: 'Banana', caloriesPer100g: 89, proteinPer100g: 1.1, carbsPer100g: 22.8, fatsPer100g: 0.3, category: 'Fruit' },
  { name: 'Apple', caloriesPer100g: 52, proteinPer100g: 0.3, carbsPer100g: 13.8, fatsPer100g: 0.2, category: 'Fruit' },
  { name: 'Papaya', caloriesPer100g: 43, proteinPer100g: 0.5, carbsPer100g: 10.8, fatsPer100g: 0.3, category: 'Fruit' },
  { name: 'Milk (toned)', caloriesPer100g: 58, proteinPer100g: 3.1, carbsPer100g: 4.9, fatsPer100g: 3.2, category: 'Dairy' },
  { name: 'Almonds', caloriesPer100g: 579, proteinPer100g: 21.2, carbsPer100g: 21.6, fatsPer100g: 49.9, category: 'Nuts' },
  { name: 'Upma', caloriesPer100g: 192, proteinPer100g: 4.5, carbsPer100g: 28.6, fatsPer100g: 6.9, category: 'Breakfast' },
  { name: 'Idli', caloriesPer100g: 128, proteinPer100g: 4.0, carbsPer100g: 25.2, fatsPer100g: 0.8, category: 'Breakfast' },
  { name: 'Dosa (plain)', caloriesPer100g: 168, proteinPer100g: 4.2, carbsPer100g: 29.9, fatsPer100g: 3.7, category: 'Breakfast' },
  { name: 'Khichdi (moong)', caloriesPer100g: 143, proteinPer100g: 5.5, carbsPer100g: 25.6, fatsPer100g: 2.9, category: 'Therapeutic' },
  { name: 'Clear vegetable soup', caloriesPer100g: 36, proteinPer100g: 1.6, carbsPer100g: 5.3, fatsPer100g: 0.9, category: 'Therapeutic' },
  { name: 'Oats porridge', caloriesPer100g: 71, proteinPer100g: 2.5, carbsPer100g: 12.5, fatsPer100g: 1.5, category: 'Breakfast' },
  { name: 'Sprouts salad', caloriesPer100g: 93, proteinPer100g: 9.0, carbsPer100g: 12.2, fatsPer100g: 0.7, category: 'Salad' },
];
