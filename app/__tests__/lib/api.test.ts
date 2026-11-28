import { ApiError, createDraftMeal, saveDraftItems, uploadMealPhoto, getProfile, isAllowed, latestWeight, requestEstimate, saveProfile } from '../../src/lib/api';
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
