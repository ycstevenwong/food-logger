import type { MealItem, Totals } from './types';

const round1 = (n: number) => Math.round(n * 10) / 10;

function scale(item: MealItem): Totals {
  const f = item.grams / 100;
  return {
    kcal: item.per100g.kcal * f,
    proteinG: item.per100g.proteinG * f,
    carbsG: item.per100g.carbsG * f,
    fatG: item.per100g.fatG * f,
  };
}

function rounded(t: Totals): Totals {
  return {
    kcal: Math.round(t.kcal),
    proteinG: round1(t.proteinG),
    carbsG: round1(t.carbsG),
    fatG: round1(t.fatG),
  };
}

export function itemTotals(item: MealItem): Totals {
  return rounded(scale(item));
}

export function sumTotals(items: MealItem[]): Totals {
  const sum = items.reduce<Totals>((acc, it) => {
    const t = scale(it);
    return {
      kcal: acc.kcal + t.kcal,
      proteinG: acc.proteinG + t.proteinG,
      carbsG: acc.carbsG + t.carbsG,
      fatG: acc.fatG + t.fatG,
    };
  }, { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });
  return rounded(sum);
}

export function setGrams(item: MealItem, grams: number): MealItem {
  if (!Number.isFinite(grams) || grams <= 0 || grams > 5000) return item;
  return { ...item, grams };
}

export function applyMultiplier(item: MealItem, m: 0.5 | 1 | 1.5 | 2, baseGrams: number): MealItem {
  return setGrams(item, baseGrams * m);
}

export function manualItem(name: string, grams: number, kcal: number): MealItem {
  return {
    name,
    grams,
    per100g: { kcal: (kcal / grams) * 100, proteinG: 0, carbsG: 0, fatG: 0 },
    source: 'manual',
    sgDishId: null,
    confidence: null,
  };
}
