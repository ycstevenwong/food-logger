import { ApiError, getProfile, isAllowed, latestWeight, requestEstimate, saveProfile } from '../../src/lib/api';
import { supabase } from '../../src/lib/supabase';

jest.mock('../../src/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));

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
