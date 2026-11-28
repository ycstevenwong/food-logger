import { itemTotals, sumTotals, setGrams, applyMultiplier, manualItem } from '../../src/core/portions';
import type { MealItem } from '../../src/core/types';

const item: MealItem = {
  name: 'chicken rice', grams: 350,
  per100g: { kcal: 170, proteinG: 8, carbsG: 22, fatG: 5.5 },
  source: 'sgfoodid', sgDishId: 1, confidence: 'high',
};

test('itemTotals scales per100g by grams', () =>
  expect(itemTotals(item)).toEqual({ kcal: 595, proteinG: 28, carbsG: 77, fatG: 19.3 }));
test('sumTotals of empty is zeros', () =>
  expect(sumTotals([])).toEqual({ kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 }));
test('sumTotals adds items', () =>
  expect(sumTotals([item, item]).kcal).toBe(1190));
test.each([0, -5, NaN, 5001])('setGrams(%p) returns same object', (g) =>
  expect(setGrams(item, g)).toBe(item));
test('setGrams updates valid grams', () => {
  const r = setGrams(item, 200);
  expect(r.grams).toBe(200);
  expect(r).not.toBe(item);
});
test('applyMultiplier', () => expect(applyMultiplier(item, 1.5, 300).grams).toBe(450));
test('manualItem derives per100g', () => {
  const m = manualItem('kopi', 250, 120);
  expect(m.per100g.kcal).toBe(48);
  expect(m.per100g).toMatchObject({ proteinG: 0, carbsG: 0, fatG: 0 });
  expect(m.source).toBe('manual');
});
