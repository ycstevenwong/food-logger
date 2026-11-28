import { assert, assertEquals } from 'jsr:@std/assert@1';
import {
  type Deps,
  estimate,
  isOwnPhotoPath,
  MAX_TEXT,
  type ModelItem,
  type ModelRequest,
  sgtDayStart,
} from './estimate.ts';

const chickenRice: ModelItem = {
  name: 'chicken rice',
  grams: 350,
  kcal_100g: 200,
  protein_100g: 10,
  carbs_100g: 25,
  fat_100g: 6,
  confidence: 'medium',
};

function makeDeps(over: Partial<Deps> = {}) {
  const calls = { model: [] as ModelRequest[], record: 0, count: 0 };
  const deps: Deps = {
    callModel: (req) => {
      calls.model.push(req);
      return Promise.resolve([chickenRice]);
    },
    matchDish: () => Promise.resolve(null),
    loadPhoto: () => Promise.resolve(new Uint8Array([1, 2, 3])),
    countCallsToday: () => {
      calls.count++;
      return Promise.resolve(0);
    },
    recordCall: () => {
      calls.record++;
      return Promise.resolve();
    },
    ...over,
  };
  return { deps, calls };
}

const textInput = { userId: 'u1', mode: 'text' as const, text: 'chicken rice' };

Deno.test('matched item takes HPB per-100g, keeps model grams/confidence', async () => {
  const { deps } = makeDeps({
    matchDish: () =>
      Promise.resolve({
        id: 42,
        name: 'Chicken rice',
        kcal_100g: 170,
        protein_100g: 8,
        carbs_100g: 22,
        fat_100g: 5,
      }),
  });
  const r = await estimate(textInput, deps);
  assertEquals(r.status, 200);
  if (r.status !== 200) return;
  const it = r.items[0];
  assertEquals(it.per100g.kcal, 170);
  assertEquals(it.per100g.proteinG, 8);
  assertEquals(it.source, 'sgfoodid');
  assertEquals(it.sgDishId, 42);
  assertEquals(it.grams, 350);
  assertEquals(it.confidence, 'medium');
});

Deno.test('unmatched item keeps model values', async () => {
  const { deps } = makeDeps();
  const r = await estimate(textInput, deps);
  assertEquals(r.status, 200);
  if (r.status !== 200) return;
  assertEquals(r.items[0].per100g.kcal, 200);
  assertEquals(r.items[0].source, 'claude');
  assertEquals(r.items[0].sgDishId, null);
});

Deno.test('matchDish failure degrades to model values', async () => {
  const { deps } = makeDeps({ matchDish: () => Promise.reject(new Error('x')) });
  const r = await estimate(textInput, deps);
  assertEquals(r.status, 200);
  if (r.status === 200) assertEquals(r.items[0].source, 'claude');
});

Deno.test('empty model result is 200 with no items', async () => {
  const { deps } = makeDeps({ callModel: () => Promise.resolve([]) });
  assertEquals(await estimate(textInput, deps), { status: 200, items: [] });
});

Deno.test('cap reached -> 429, model and record never invoked', async () => {
  const { deps, calls } = makeDeps({ countCallsToday: () => Promise.resolve(30) });
  const r = await estimate(textInput, deps);
  assertEquals(r, { status: 429, error: 'daily_cap' });
  assertEquals(calls.model.length, 0);
  assertEquals(calls.record, 0);
});

Deno.test('29 calls still allowed', async () => {
  const { deps, calls } = makeDeps({ countCallsToday: () => Promise.resolve(29) });
  assertEquals((await estimate(textInput, deps)).status, 200);
  assertEquals(calls.record, 1);
});

Deno.test('model failure -> 502 but attempt was recorded', async () => {
  const { deps, calls } = makeDeps({
    callModel: () => Promise.reject(new Error('refusal')),
  });
  const r = await estimate(textInput, deps);
  assertEquals(r, { status: 502, error: 'model_failed' });
  assertEquals(calls.record, 1);
});

Deno.test('recordCall failure fails closed without calling the model', async () => {
  const { deps, calls } = makeDeps({ recordCall: () => Promise.reject(new Error('db')) });
  const r = await estimate(textInput, deps);
  assertEquals(r.status, 502);
  assertEquals(calls.model.length, 0);
});

Deno.test('text mode passes text and no image', async () => {
  const { deps, calls } = makeDeps();
  await estimate(textInput, deps);
  assertEquals(calls.model[0].text, 'chicken rice');
  assertEquals(calls.model[0].image, null);
});

Deno.test('photo mode passes image bytes plus hint', async () => {
  const { deps, calls } = makeDeps();
  await estimate({ userId: 'u1', mode: 'photo', photoPath: 'u1/m.jpg', hint: 'no egg' }, deps);
  assertEquals(calls.model[0].image, new Uint8Array([1, 2, 3]));
  assertEquals(calls.model[0].text, 'no egg');
});

Deno.test('photo load failure -> 404 and nothing is spent', async () => {
  const { deps, calls } = makeDeps({ loadPhoto: () => Promise.reject(new Error('nf')) });
  const r = await estimate(
    { userId: 'u1', mode: 'photo', photoPath: 'u1/m.jpg', hint: null },
    deps,
  );
  assertEquals(r, { status: 404, error: 'meal_or_photo_not_found' });
  assertEquals(calls.record, 0);
});

Deno.test('invalid model items are dropped, grams clamped', async () => {
  const bad = (grams: number) => ({ ...chickenRice, grams });
  const { deps } = makeDeps({
    callModel: () =>
      Promise.resolve([bad(0), bad(-5), bad(NaN), bad(Infinity), bad(99999), bad(120)]),
  });
  const r = await estimate(textInput, deps);
  assertEquals(r.status, 200);
  if (r.status !== 200) return;
  assertEquals(r.items.map((i) => i.grams), [5000, 120]);
});

Deno.test('sgtDayStart: 16:30Z is 00:30 SGT next day', () => {
  assertEquals(
    sgtDayStart(new Date('2026-11-28T16:30:00Z')).toISOString(),
    '2026-11-28T16:00:00.000Z',
  );
});

Deno.test('sgtDayStart: 15:59Z is still the same SGT day', () => {
  assertEquals(
    sgtDayStart(new Date('2026-11-28T15:59:59Z')).toISOString(),
    '2026-11-27T16:00:00.000Z',
  );
  assert(true);
});

Deno.test('null and non-object model items are skipped', async () => {
  const { deps } = makeDeps({
    callModel: () =>
      Promise.resolve([null, 'x', 7, chickenRice] as unknown as ModelItem[]),
  });
  const r = await estimate(textInput, deps);
  assertEquals(r.status, 200);
  if (r.status !== 200) return;
  assertEquals(r.items.length, 1);
  assertEquals(r.items[0].name, 'chicken rice');
});

Deno.test('photo hint is capped at MAX_TEXT', async () => {
  const { deps, calls } = makeDeps();
  await estimate(
    { userId: 'u1', mode: 'photo', photoPath: 'u1/m.jpg', hint: 'a'.repeat(MAX_TEXT + 500) },
    deps,
  );
  assertEquals(MAX_TEXT, 2000);
  assertEquals(calls.model[0].text.length, MAX_TEXT);
});

Deno.test('isOwnPhotoPath accepts only exactly {userId}/{mealId}.jpg', () => {
  assertEquals(isOwnPhotoPath('u1/m1.jpg', 'u1', 'm1'), true);
  assertEquals(isOwnPhotoPath('u1/../u2/m1.jpg', 'u1', 'm1'), false);
  assertEquals(isOwnPhotoPath('u1/../u2/x.jpg', 'u1', 'm1'), false);
  assertEquals(isOwnPhotoPath('u1/m2.jpg', 'u1', 'm1'), false);
  assertEquals(isOwnPhotoPath('u2/m1.jpg', 'u1', 'm1'), false);
  assertEquals(isOwnPhotoPath('u1/m1.jpg/../x.jpg', 'u1', 'm1'), false);
  assertEquals(isOwnPhotoPath('u1/m1.png', 'u1', 'm1'), false);
  assertEquals(isOwnPhotoPath(null, 'u1', 'm1'), false);
});
