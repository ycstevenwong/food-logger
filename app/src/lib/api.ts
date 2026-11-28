import { supabase } from './supabase';
import type { ActivityLevel, Goal, Profile, Sex } from '../core/types';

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
