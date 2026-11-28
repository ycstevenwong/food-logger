import { ApiError, confirmMeal, createDraftMeal, deleteMeal, getMeal, saveDraftItems, uploadMealPhoto, getProfile, isAllowed, latestWeight, requestEstimate, saveProfile } from '../../src/lib/api';
import { supabase } from '../../src/lib/supabase';

jest.mock('../../src/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn(), storage: { from: jest.fn() }, auth: { getUser: jest.fn() } } }));

const sb = jest.mocked(supabase);
const chain = (result: unknown) => {
  const c: Record<string, unknown> = {};
  for (const m of ['select', 'order', 'limit', 'maybeSingle', 'upsert']) c[m] = jest.fn(() => c);
  (c as { then: unknown }).then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
  return c;
};

beforeEach(() => jest.resetAllMocks());

it('maps a profile row to camelCase', async () => {
  sb.from.mockReturnValue(chain({ data: {
    height_cm: '175', birth_date: '1990-05-17', sex: 'male', activity_level: 'light',
    goal: 'lose', rate_kg_per_week: '0.5',
  }, error: null, status: 200 }) as never);
  expect(await getProfile()).toEqual({
    heightCm: 175, birthDate: '1990-05-17', sex: 'male', activityLevel: 'light', goal: 'lose', rateKgPerWeek: 0.5,
  });
});

it('returns null when there is no weight', async () => {
  sb.from.mockReturnValue(chain({ data: null, error: null, status: 200 }) as never);
  expect(await latestWeight()).toBeNull();
});

it('maps PostgREST errors to ApiError with status and code', async () => {
  sb.from.mockReturnValue(chain({ data: null, error: { message: 'denied', code: '42501' }, status: 403 }) as never);
  await expect(saveProfile({
    heightCm: 175, birthDate: '1990-05-17', sex: 'male', activityLevel: 'light', goal: 'lose', rateKgPerWeek: 0.5,
  })).rejects.toMatchObject({ name: 'ApiError', status: 403, code: '42501', message: 'denied' });
});

it('maps network failures to status 0 / network', async () => {
  sb.rpc.mockRejectedValue(new TypeError('Network request failed') as never);
  const err = await isAllowed().catch((e) => e);
  expect(err).toBeInstanceOf(ApiError);
  expect(err).toMatchObject({ status: 0, code: 'network' });
});

it('treats a true rpc result as allowed', async () => {
  sb.rpc.mockResolvedValue({ data: true, error: null, status: 200 } as never);
  expect(await isAllowed()).toBe(true);
});

describe('requestEstimate', () => {
  const sbf = supabase as unknown as { functions: { invoke: jest.Mock } };
  beforeEach(() => { (supabase as unknown as { functions: unknown }).functions = { invoke: jest.fn() }; });

  it('returns items on success', async () => {
    sbf.functions.invoke.mockResolvedValue({ data: { items: [] }, error: null });
    expect(await requestEstimate({ text: 'rice' })).toEqual([]);
    expect(sbf.functions.invoke).toHaveBeenCalledWith('estimate', { body: { text: 'rice' } });
  });

  it('maps an HTTP error response to status and code', async () => {
    sbf.functions.invoke.mockResolvedValue({
      data: null,
      error: { message: 'non-2xx', context: { status: 429, json: async () => ({ error: 'daily_cap' }) } },
    });
    await expect(requestEstimate({ mealId: 'm' })).rejects.toMatchObject({ status: 429, code: 'daily_cap' });
  });

  it('maps a fetch failure (no response) to network', async () => {
    sbf.functions.invoke.mockResolvedValue({ data: null, error: { message: 'Failed to send' } });
    await expect(requestEstimate({ mealId: 'm' })).rejects.toMatchObject({ status: 0, code: 'network' });
  });
});

describe('capture helpers', () => {
  const item = {
    name: 'Rice', grams: 150, per100g: { kcal: 130, proteinG: 2.7, carbsG: 28, fatG: 0.3 },
    source: 'sgfoodid' as const, sgDishId: 7, confidence: 'high' as const,
  };
  const rec = () => {
    const calls: string[] = [];
    const c: Record<string, jest.Mock> = {};
    for (const m of ['insert', 'select', 'single', 'delete', 'update', 'eq']) {
      c[m] = jest.fn(() => { calls.push(m); return c; });
    }
    (c as unknown as { then: unknown }).then = (res: (v: unknown) => unknown) =>
      Promise.resolve({ data: { id: 'new-id' }, error: null, status: 200 }).then(res);
    return { c, calls };
  };

  it('createDraftMeal inserts snake_case columns as draft and returns the id', async () => {
    const { c } = rec();
    sb.from.mockReturnValue(c as never);
    const at = new Date('2026-11-28T04:00:00Z');
    expect(await createDraftMeal({ eatenAt: at, mealType: 'lunch', hint: 'h', inputText: 't' })).toEqual({ id: 'new-id' });
    expect(sb.from).toHaveBeenCalledWith('meals');
    expect(c.insert).toHaveBeenCalledWith({
      eaten_at: at.toISOString(), meal_type: 'lunch', hint: 'h', input_text: 't', status: 'draft',
    });
  });

  describe('uploadMealPhoto', () => {
    const upload = jest.fn();
    beforeEach(() => {
      upload.mockReset();
      (sb.storage.from as jest.Mock).mockReturnValue({ upload });
      (sb.auth.getUser as jest.Mock).mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    });

    it('uploads to {user}/{meal}.jpg with upsert and sets photo_path', async () => {
      upload.mockResolvedValue({ data: {}, error: null });
      const { c } = rec();
      sb.from.mockReturnValue(c as never);
      const bytes = new Uint8Array([1]);
      expect(await uploadMealPhoto('m1', bytes)).toBe('u1/m1.jpg');
      expect(sb.storage.from).toHaveBeenCalledWith('meal-photos');
      expect(upload).toHaveBeenCalledWith('u1/m1.jpg', bytes, { contentType: 'image/jpeg', upsert: true });
      expect(sb.from).toHaveBeenCalledWith('meals');
      expect(c.update).toHaveBeenCalledWith({ photo_path: 'u1/m1.jpg' });
      expect(c.eq).toHaveBeenCalledWith('id', 'm1');
    });

    it('raises ApiError when the upload fails', async () => {
      upload.mockResolvedValue({ data: null, error: { message: 'denied' }, status: 403 });
      await expect(uploadMealPhoto('m1', new Uint8Array([1]))).rejects.toBeInstanceOf(ApiError);
      expect(sb.from).not.toHaveBeenCalled();
    });
  });

  describe('saveDraftItems', () => {
    it('deletes by meal_id, then inserts mapped rows with position', async () => {
      const { c, calls } = rec();
      sb.from.mockReturnValue(c as never);
      await saveDraftItems('m1', [item, { ...item, name: 'Egg', sgDishId: null, source: 'claude', confidence: null }]);
      expect(sb.from).toHaveBeenCalledWith('meal_items');
      expect(c.eq).toHaveBeenCalledWith('meal_id', 'm1');
      expect(calls.indexOf('delete')).toBeLessThan(calls.indexOf('insert'));
      const rows = c.insert.mock.calls[0][0];
      expect(rows).toHaveLength(2);
      expect(rows[0]).toEqual({
        meal_id: 'm1', name: 'Rice', grams: 150, kcal_100g: 130, protein_100g: 2.7, carbs_100g: 28,
        fat_100g: 0.3, source: 'sgfoodid', sg_dish_id: 7, confidence: 'high', position: 0,
      });
      expect(rows[1]).toMatchObject({ name: 'Egg', position: 1, sg_dish_id: null, confidence: null });
    });

    it('an empty array deletes without inserting', async () => {
      const { c } = rec();
      sb.from.mockReturnValue(c as never);
      await saveDraftItems('m1', []);
      expect(c.delete).toHaveBeenCalled();
      expect(c.insert).not.toHaveBeenCalled();
    });
  });
});

describe('meal read/confirm/delete', () => {
  const log: string[] = [];
  const mk = (table: string, result: unknown) => {
    const c: Record<string, jest.Mock> = {};
    for (const m of ['select', 'eq', 'order', 'maybeSingle', 'delete', 'insert', 'update']) {
      c[m] = jest.fn(() => { log.push(`${table}.${m}`); return c; });
    }
    (c as unknown as { then: unknown }).then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
    return c;
  };
  const ok = (data: unknown) => ({ data, error: null, status: 200 });
  const storage = { createSignedUrl: jest.fn(), remove: jest.fn() };
  beforeEach(() => {
    log.length = 0;
    storage.createSignedUrl.mockReset();
    storage.remove.mockReset();
    (sb.storage.from as jest.Mock).mockReturnValue(storage);
  });

  const mealRow = { id: 'm1', eaten_at: '2026-11-28T04:00:00Z', meal_type: 'lunch', photo_path: 'u1/m1.jpg', hint: null, status: 'draft' };
  const itemRow = {
    id: 'i1', name: 'Rice', grams: '150', kcal_100g: '130', protein_100g: '2.7', carbs_100g: '28', fat_100g: '0.3',
    source: 'sgfoodid', sg_dish_id: 7, confidence: 'high',
  };

  it('getMeal loads the meal, items ordered by position, and a 1h signed URL', async () => {
    const meals = mk('meals', ok(mealRow));
    const items = mk('meal_items', ok([itemRow]));
    sb.from.mockImplementation(((t: string) => (t === 'meals' ? meals : items)) as never);
    storage.createSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://signed' }, error: null, status: 200 });
    const res = await getMeal('m1');
    expect(items.order).toHaveBeenCalledWith('position', { ascending: true });
    expect(items.eq).toHaveBeenCalledWith('meal_id', 'm1');
    expect(storage.createSignedUrl).toHaveBeenCalledWith('u1/m1.jpg', 3600);
    expect(res.photoUrl).toBe('https://signed');
    expect(res.meal).toEqual({
      id: 'm1', eatenAt: new Date('2026-11-28T04:00:00Z'), mealType: 'lunch', photoPath: 'u1/m1.jpg', hint: null, status: 'draft',
    });
    expect(res.items).toEqual([{
      id: 'i1', name: 'Rice', grams: 150, per100g: { kcal: 130, proteinG: 2.7, carbsG: 28, fatG: 0.3 },
      source: 'sgfoodid', sgDishId: 7, confidence: 'high',
    }]);
  });

  it('getMeal returns a null photoUrl without a photo_path', async () => {
    sb.from.mockImplementation(((t: string) => (t === 'meals' ? mk(t, ok({ ...mealRow, photo_path: null })) : mk(t, ok([])))) as never);
    const res = await getMeal('m1');
    expect(res.photoUrl).toBeNull();
    expect(storage.createSignedUrl).not.toHaveBeenCalled();
  });

  it('getMeal throws ApiError 404 not_found when no row is visible', async () => {
    sb.from.mockImplementation(((t: string) => mk(t, ok(null))) as never);
    await expect(getMeal('nope')).rejects.toMatchObject({ name: 'ApiError', status: 404, code: 'not_found' });
  });

  it('confirmMeal replaces items first, then marks the meal confirmed with its type', async () => {
    const meals = mk('meals', ok(null));
    const items = mk('meal_items', ok(null));
    sb.from.mockImplementation(((t: string) => (t === 'meals' ? meals : items)) as never);
    const it = fromRowItem();
    await confirmMeal('m1', [it], 'dinner');
    expect(log.indexOf('meal_items.insert')).toBeGreaterThan(-1);
    expect(log.indexOf('meal_items.insert')).toBeLessThan(log.indexOf('meals.update'));
    expect(meals.update).toHaveBeenCalledWith({ status: 'confirmed', meal_type: 'dinner' });
    expect(meals.eq).toHaveBeenCalledWith('id', 'm1');
  });

  it('confirmMeal leaves the meal untouched when saving items fails', async () => {
    const meals = mk('meals', ok(null));
    const items = mk('meal_items', { data: null, error: { message: 'boom' }, status: 500 });
    sb.from.mockImplementation(((t: string) => (t === 'meals' ? meals : items)) as never);
    await expect(confirmMeal('m1', [fromRowItem()], 'dinner')).rejects.toMatchObject({ status: 500 });
    expect(meals.update).not.toHaveBeenCalled();
  });

  function fromRowItem() {
    return {
      name: 'Rice', grams: 150, per100g: { kcal: 130, proteinG: 2.7, carbsG: 28, fatG: 0.3 },
      source: 'sgfoodid' as const, sgDishId: 7, confidence: 'high' as const,
    };
  }

  it('deleteMeal removes the photo then the row', async () => {
    const meals = mk('meals', ok({ photo_path: 'u1/m1.jpg' }));
    sb.from.mockReturnValue(meals as never);
    storage.remove.mockImplementation(async () => { log.push('storage.remove'); return ok([]); });
    await deleteMeal('m1');
    expect(storage.remove).toHaveBeenCalledWith(['u1/m1.jpg']);
    expect(log.indexOf('storage.remove')).toBeLessThan(log.indexOf('meals.delete'));
    expect(meals.eq).toHaveBeenLastCalledWith('id', 'm1');
  });

  it('deleteMeal skips storage when there is no photo', async () => {
    const meals = mk('meals', ok({ photo_path: null }));
    sb.from.mockReturnValue(meals as never);
    await deleteMeal('m1');
    expect(storage.remove).not.toHaveBeenCalled();
    expect(meals.delete).toHaveBeenCalled();
  });

  it('deleteMeal still deletes the row when the storage remove fails', async () => {
    const meals = mk('meals', ok({ photo_path: 'u1/m1.jpg' }));
    sb.from.mockReturnValue(meals as never);
    storage.remove.mockResolvedValue({ data: null, error: { message: 'storage down' }, status: 500 });
    await deleteMeal('m1');
    expect(meals.delete).toHaveBeenCalled();
  });
});
