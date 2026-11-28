import { supabase } from './supabase';
import type { ActivityLevel, Goal, MealItem, MealType, Profile, Sex } from '../core/types';

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

interface SbError {
  message: string;
  code?: string;
  status?: number;
}

function toApiError(e: SbError, status?: number): ApiError {
  return new ApiError(e.message, status ?? e.status ?? 400, e.code ?? 'unknown');
}

async function call<T>(run: () => PromiseLike<{ data: T; error: SbError | null; status?: number }>): Promise<T> {
  let res;
  try {
    res = await run();
  } catch (e) {
    throw new ApiError(e instanceof Error ? e.message : 'Network error', 0, 'network');
  }
  if (res.error) {
    // supabase-js reports fetch failures as an error with status 0 / no code
    const status = res.status ?? 0;
    throw status === 0 ? new ApiError(res.error.message, 0, 'network') : toApiError(res.error, status);
  }
  return res.data;
}

interface ProfileRow {
  height_cm: number;
  birth_date: string;
  sex: Sex;
  activity_level: ActivityLevel;
  goal: Goal;
  rate_kg_per_week: number;
}

export async function getProfile(): Promise<Profile | null> {
  const row = await call<ProfileRow | null>(() =>
    supabase.from('profiles').select('*').maybeSingle() as never);
  if (!row) return null;
  return {
    heightCm: Number(row.height_cm),
    birthDate: row.birth_date,
    sex: row.sex,
    activityLevel: row.activity_level,
    goal: row.goal,
    rateKgPerWeek: Number(row.rate_kg_per_week),
  };
}

export async function saveProfile(p: Profile): Promise<void> {
  await call(() =>
    supabase.from('profiles').upsert(
      {
        height_cm: p.heightCm,
        birth_date: p.birthDate,
        sex: p.sex,
        activity_level: p.activityLevel,
        goal: p.goal,
        rate_kg_per_week: p.rateKgPerWeek,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    ) as never);
}

export async function latestWeight(): Promise<number | null> {
  const row = await call<{ kg: number } | null>(() =>
    supabase.from('weights').select('kg').order('logged_at', { ascending: false }).limit(1).maybeSingle() as never);
  return row ? Number(row.kg) : null;
}

export async function logWeight(kg: number): Promise<void> {
  await call(() => supabase.from('weights').insert({ kg }) as never);
}

export async function isAllowed(): Promise<boolean> {
  const data = await call<boolean | null>(() => supabase.rpc('is_allowed') as never);
  return data === true;
}

export async function createDraftMeal(input: {
  eatenAt: Date;
  mealType: MealType;
  hint?: string;
  inputText?: string;
}): Promise<{ id: string }> {
  const row = await call<{ id: string }>(() =>
    supabase
      .from('meals')
      .insert({
        eaten_at: input.eatenAt.toISOString(),
        meal_type: input.mealType,
        hint: input.hint ?? null,
        input_text: input.inputText ?? null,
        status: 'draft',
      })
      .select('id')
      .single() as never);
  return { id: row.id };
}

export async function uploadMealPhoto(mealId: string, jpeg: Uint8Array): Promise<string> {
  let userId: string | undefined;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    userId = data.user?.id;
  } catch (e) {
    throw new ApiError(e instanceof Error ? e.message : 'Network error', 0, 'network');
  }
  if (!userId) throw new ApiError('Not signed in', 401, 'unauthenticated');
  const path = `${userId}/${mealId}.jpg`;
  await call(() =>
    supabase.storage.from('meal-photos').upload(path, jpeg, { contentType: 'image/jpeg', upsert: true }) as never);
  await call(() => supabase.from('meals').update({ photo_path: path }).eq('id', mealId) as never);
  return path;
}

export async function requestEstimate(body: { mealId: string } | { text: string }): Promise<MealItem[]> {
  let res: { data: { items?: MealItem[] } | null; error: (Error & { context?: unknown }) | null };
  try {
    res = (await supabase.functions.invoke('estimate', { body })) as never;
  } catch (e) {
    throw new ApiError(e instanceof Error ? e.message : 'Network error', 0, 'network');
  }
  if (res.error) {
    const ctx = res.error.context as { status?: number; json?: () => Promise<{ error?: string }> } | undefined;
    if (!ctx || typeof ctx.status !== 'number') throw new ApiError(res.error.message, 0, 'network');
    let code = 'unknown';
    try {
      const j = await ctx.json?.();
      if (j?.error) code = j.error;
    } catch {
      // body was not JSON; keep 'unknown'
    }
    throw new ApiError(res.error.message, ctx.status, code);
  }
  return res.data?.items ?? [];
}

export async function saveDraftItems(mealId: string, items: MealItem[]): Promise<void> {
  await call(() => supabase.from('meal_items').delete().eq('meal_id', mealId) as never);
  if (items.length === 0) return;
  await call(() =>
    supabase.from('meal_items').insert(
      items.map((it, i) => ({
        meal_id: mealId,
        name: it.name,
        grams: it.grams,
        kcal_100g: it.per100g.kcal,
        protein_100g: it.per100g.proteinG,
        carbs_100g: it.per100g.carbsG,
        fat_100g: it.per100g.fatG,
        source: it.source,
        sg_dish_id: it.sgDishId,
        confidence: it.confidence,
        position: i,
      })),
    ) as never);
}
