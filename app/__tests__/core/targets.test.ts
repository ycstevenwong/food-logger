import { calculateTargets, ageOn } from '../../src/core/targets';
import type { Profile } from '../../src/core/types';

const p: Profile = { heightCm: 175, birthDate: '1996-01-15', sex: 'male',
  activityLevel: 'moderate', goal: 'maintain', rateKgPerWeek: 0 };
const today = new Date('2026-11-28');

test('male maintain', () => expect(calculateTargets(p, 75, today))
  .toEqual({ bmr: 1699, tdee: 2633, kcal: 2633, proteinG: 135, fatG: 73, carbsG: 359 }));
test('lose 0.5kg/week subtracts 550', () =>
  expect(calculateTargets({ ...p, goal: 'lose', rateKgPerWeek: 0.5 }, 75, today))
    .toMatchObject({ kcal: 2083, proteinG: 135, fatG: 58, carbsG: 256 }));
test('gain adds', () => expect(calculateTargets({ ...p, goal: 'gain', rateKgPerWeek: 0.25 }, 75, today).kcal).toBe(2908));
test('female constant -161', () => expect(calculateTargets({ ...p, sex: 'female' }, 75, today).bmr).toBe(1533));
test('clamps kcal to BMR', () =>
  expect(calculateTargets({ ...p, activityLevel: 'sedentary', goal: 'lose', rateKgPerWeek: 1 }, 75, today).kcal).toBe(1699));
test('age before birthday this year', () => expect(ageOn('1996-12-01', today)).toBe(29));
