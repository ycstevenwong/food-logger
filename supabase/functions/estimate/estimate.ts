// Pure estimation logic. All I/O is injected through Deps so it is testable with fakes.

export const DAILY_CAP = 30;
export const MAX_GRAMS = 5000;
export const MAX_TEXT = 2000; // cap on user text and photo hints sent to the model
const SGT_OFFSET_MS = 8 * 60 * 60 * 1000; // Singapore is fixed UTC+8, no DST

// Duplicated from app/src/core/types.ts (Deno cannot import from app/).
export type MealItem = {
  name: string;
  grams: number;
  per100g: { kcal: number; proteinG: number; carbsG: number; fatG: number };
  source: 'sgfoodid' | 'claude' | 'manual';
  sgDishId: number | null;
  confidence: 'low' | 'medium' | 'high' | null;
};

export type ModelItem = {
  name: string;
  grams: number;
  kcal_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
  confidence: 'low' | 'medium' | 'high';
};

export type SgDish = {
  id: number;
  name: string;
  kcal_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
};

export type ModelRequest = { image: Uint8Array | null; text: string };

export type Deps = {
  callModel(req: ModelRequest): Promise<ModelItem[]>;
  matchDish(name: string): Promise<SgDish | null>;
  loadPhoto(path: string): Promise<Uint8Array>;
  countCallsToday(userId: string): Promise<number>;
  recordCall(userId: string): Promise<void>;
};

export type EstimateInput =
  | { userId: string; mode: 'text'; text: string }
  | { userId: string; mode: 'photo'; photoPath: string; hint: string | null };

export type EstimateResult =
  | { status: 200; items: MealItem[] }
  | { status: 404; error: 'meal_or_photo_not_found' }
  | { status: 429; error: 'daily_cap' }
  | { status: 502; error: 'model_failed' };

/** Start (as a UTC instant) of the Singapore calendar day containing `now`. */
export function sgtDayStart(now: Date): Date {
  const sgt = now.getTime() + SGT_OFFSET_MS;
  const dayMs = 24 * 60 * 60 * 1000;
  return new Date(Math.floor(sgt / dayMs) * dayMs - SGT_OFFSET_MS);
}

/** A meal's photo must live exactly at `{userId}/{mealId}.jpg`; anything else is rejected. */
export function isOwnPhotoPath(path: unknown, userId: string, mealId: string): boolean {
  return typeof path === 'string' && path === `${userId}/${mealId}.jpg`;
}

const CONFIDENCES = ['low', 'medium', 'high'] as const;

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0;
}

export async function estimate(input: EstimateInput, deps: Deps): Promise<EstimateResult> {
  let req: ModelRequest;
  if (input.mode === 'text') {
    req = { image: null, text: input.text };
  } else {
    let image: Uint8Array;
    try {
      image = await deps.loadPhoto(input.photoPath);
    } catch {
      return { status: 404, error: 'meal_or_photo_not_found' };
    }
    req = { image, text: (input.hint ?? '').slice(0, MAX_TEXT) };
  }

  try {
    if ((await deps.countCallsToday(input.userId)) >= DAILY_CAP) {
      return { status: 429, error: 'daily_cap' };
    }
    // Record before calling: a failed paid attempt still counts. Fail closed if we can't record.
    await deps.recordCall(input.userId);
  } catch {
    return { status: 502, error: 'model_failed' };
  }

  let modelItems: ModelItem[];
  try {
    modelItems = await deps.callModel(req);
  } catch {
    return { status: 502, error: 'model_failed' };
  }

  const items: MealItem[] = [];
  for (const m of modelItems) {
    if (m === null || typeof m !== 'object') continue;
    if (typeof m.grams !== 'number' || !Number.isFinite(m.grams) || m.grams <= 0) continue;
    if (typeof m.name !== 'string' || m.name.trim() === '') continue;
    const grams = Math.min(m.grams, MAX_GRAMS);
    const confidence = CONFIDENCES.includes(m.confidence) ? m.confidence : null;
    let dish: SgDish | null = null;
    try {
      dish = await deps.matchDish(m.name);
    } catch {
      dish = null; // matching is best-effort; fall back to the model's values
    }
    if (dish) {
      items.push({
        name: m.name,
        grams,
        per100g: {
          kcal: dish.kcal_100g,
          proteinG: dish.protein_100g,
          carbsG: dish.carbs_100g,
          fatG: dish.fat_100g,
        },
        source: 'sgfoodid',
        sgDishId: dish.id,
        confidence,
      });
    } else {
      items.push({
        name: m.name,
        grams,
        per100g: {
          kcal: num(m.kcal_100g),
          proteinG: num(m.protein_100g),
          carbsG: num(m.carbs_100g),
          fatG: num(m.fat_100g),
        },
        source: 'claude',
        sgDishId: null,
        confidence,
      });
    }
  }
  return { status: 200, items };
}
