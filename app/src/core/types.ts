export type Sex = 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type Goal = 'lose' | 'maintain' | 'gain';

export interface Profile {
  heightCm: number;
  birthDate: string; // YYYY-MM-DD
  sex: Sex;
  activityLevel: ActivityLevel;
  goal: Goal;
  rateKgPerWeek: number;
}

export interface Targets {
  bmr: number;
  tdee: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type ItemSource = 'sgfoodid' | 'claude' | 'manual';

export interface Per100g {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface MealItem {
  id?: string;
  name: string;
  grams: number;
  per100g: Per100g;
  source: ItemSource;
  sgDishId: number | null;
  confidence: 'low' | 'medium' | 'high' | null;
}

export interface Totals {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}
