import { mealTypeFor } from '../../src/core/mealType';

const at = (h: number, m = 0) => new Date(2026, 10, 28, h, m);

test.each([
  [5, 0, 'breakfast'], [10, 59, 'breakfast'], [11, 0, 'lunch'], [14, 59, 'lunch'],
  [15, 0, 'snack'], [17, 0, 'dinner'], [21, 59, 'dinner'], [22, 0, 'snack'], [3, 0, 'snack'],
] as const)('%i:%i -> %s', (h, m, expected) => expect(mealTypeFor(at(h, m))).toBe(expected));
