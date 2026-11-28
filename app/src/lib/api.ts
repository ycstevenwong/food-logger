import { supabase } from './supabase';
import { localDayRange } from '../core/days';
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

interface ItemRow {
  id?: string;
  name: string;
  grams: number | string;
  kcal_100g: number | string;
  protein_100g: number | string;
  carbs_100g: number | string;
  fat_100g: number | string;
  source: MealItem['source'];
  sg_dish_id: number | null;
  confidence: MealItem['confidence'];
}

function toItemRow(it: MealItem) {
  return {
    name: it.name,
    grams: it.grams,
    kcal_100g: it.per100g.kcal,
    protein_100g: it.per100g.proteinG,
    carbs_100g: it.per100g.carbsG,
    fat_100g: it.per100g.fatG,
    source: it.source,
    sg_dish_id: it.sgDishId,
    confidence: it.confidence,
  };
}

function fromItemRow(r: ItemRow): MealItem {
  return {
    id: r.id,
    name: r.name,
    grams: Number(r.grams),
    per100g: {
      kcal: Number(r.kcal_100g),
      proteinG: Number(r.protein_100g),
      carbsG: Number(r.carbs_100g),
      fatG: Number(r.fat_100g),
    },
    source: r.source,
    sgDishId: r.sg_dish_id,
    confidence: r.confidence,
  };
}

// Delete + insert run in one database transaction (see migration 0002).
export async function saveDraftItems(mealId: string, items: MealItem[]): Promise<void> {
  await call(() =>
    supabase.rpc('replace_meal_items', { p_meal_id: mealId, p_items: items.map(toItemRow) }) as never);
}

export interface Meal {
  id: string;
  eatenAt: Date;
  mealType: MealType;
  photoPath: string | null;
  hint: string | null;
  inputText: string | null;
  status: 'draft' | 'confirmed';
}

interface MealRow {
  id: string;
  eaten_at: string;
  meal_type: MealType;
  photo_path: string | null;
  hint: string | null;
  input_text: string | null;
  status: 'draft' | 'confirmed';
}

export async function getMeal(mealId: string): Promise<{ meal: Meal; items: MealItem[]; photoUrl: string | null }> {
  const row = await call<MealRow | null>(() =>
    supabase.from('meals').select('*').eq('id', mealId).maybeSingle() as never);
  if (!row) throw new ApiError('Meal not found', 404, 'not_found');
  const rows = await call<ItemRow[]>(() =>
    supabase.from('meal_items').select('*').eq('meal_id', mealId).order('position', { ascending: true }) as never);
  let photoUrl: string | null = null;
  if (row.photo_path) {
    const signed = await call<{ signedUrl: string }>(() =>
      supabase.storage.from('meal-photos').createSignedUrl(row.photo_path as string, 3600) as never);
    photoUrl = signed.signedUrl;
  }
  return { meal: toMeal(row), items: (rows ?? []).map(fromItemRow), photoUrl };
}

function toMeal(row: MealRow): Meal {
  return {
    id: row.id,
    eatenAt: new Date(row.eaten_at),
    mealType: row.meal_type,
    photoPath: row.photo_path,
    hint: row.hint,
    inputText: row.input_text ?? null,
    status: row.status,
  };
}

export async function listMealsForDay(
  day: Date,
): Promise<Array<{ meal: Meal; items: MealItem[]; thumbUrl: string | null }>> {
  const { start, end } = localDayRange(day);
  const rows = await call<Array<MealRow & { meal_items: Array<ItemRow & { position: number }> | null }>>(() =>
    supabase
      .from('meals')
      .select('*, meal_items(*)')
      .gte('eaten_at', start.toISOString())
      .lt('eaten_at', end.toISOString())
      .order('eaten_at', { ascending: true }) as never);
  const list = rows ?? [];
  const paths = list.map((r) => r.photo_path).filter((p): p is string => !!p);
  const urls = new Map<string, string>();
  if (paths.length > 0) {
    const signed = await call<Array<{ path: string | null; signedUrl: string | null }>>(() =>
      supabase.storage.from('meal-photos').createSignedUrls(paths, 3600) as never);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
  }
  return list.map((r) => ({
    meal: toMeal(r),
    items: [...(r.meal_items ?? [])].sort((a, b) => a.position - b.position).map(fromItemRow),
    thumbUrl: r.photo_path ? (urls.get(r.photo_path) ?? null) : null,
  }));
}

export async function confirmMeal(mealId: string, items: MealItem[], mealType: MealType): Promise<void> {
  // One server-side transaction: items are replaced and the meal marked confirmed
  // together, so a failure never leaves a confirmed meal with missing or stale items.
  await call(() =>
    supabase.rpc('confirm_meal', { p_meal_id: mealId, p_items: items.map(toItemRow), p_meal_type: mealType }) as never);
}

export async function deleteMeal(mealId: string): Promise<void> {
  const row = await call<{ photo_path: string | null } | null>(() =>
    supabase.from('meals').select('photo_path').eq('id', mealId).maybeSingle() as never);
  if (row?.photo_path) {
    // Storage first, but best-effort: an orphaned photo in a private bucket is
    // acceptable, a meal that cannot be deleted is not. Items cascade with the row.
    try {
      await call(() => supabase.storage.from('meal-photos').remove([row.photo_path as string]) as never);
    } catch {
      // ignore; still delete the row
    }
  }
  await call(() => supabase.from('meals').delete().eq('id', mealId) as never);
}
