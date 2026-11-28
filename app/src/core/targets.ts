import type { ActivityLevel, Profile, Targets } from './types';

const ACTIVITY: Record<ActivityLevel, number> = {
  sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9,
};
const KCAL_PER_KG = 7700;
const PROTEIN_G_PER_KG = 1.8;

export function ageOn(birthDate: string, today: Date): number {
  const [y, m, d] = birthDate.split('-').map(Number);
  let age = today.getFullYear() - y;
  const month = today.getMonth() + 1;
  if (month < m || (month === m && today.getDate() < d)) age -= 1;
  return age;
}

export function calculateTargets(profile: Profile, weightKg: number, today: Date): Targets {
  const age = ageOn(profile.birthDate, today);
  const bmr = 10 * weightKg + 6.25 * profile.heightCm - 5 * age + (profile.sex === 'male' ? 5 : -161);
  const tdee = bmr * ACTIVITY[profile.activityLevel];
  const delta = (profile.rateKgPerWeek * KCAL_PER_KG) / 7;
  const adjusted = profile.goal === 'lose' ? tdee - delta : profile.goal === 'gain' ? tdee + delta : tdee;
  const kcal = Math.max(adjusted, bmr);
  const proteinG = PROTEIN_G_PER_KG * weightKg;
  const fatG = (0.25 * kcal) / 9;
  const carbsG = (kcal - proteinG * 4 - fatG * 9) / 4;
  return {
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
    kcal: Math.round(kcal),
    proteinG: Math.round(proteinG),
    carbsG: Math.round(carbsG),
    fatG: Math.round(fatG),
  };
}
