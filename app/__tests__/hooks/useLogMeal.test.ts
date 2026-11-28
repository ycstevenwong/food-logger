import { act, renderHook } from '@testing-library/react-native';
import { useLogMeal } from '../../src/hooks/useLogMeal';
import * as api from '../../src/lib/api';
import { prepareJpeg } from '../../src/lib/image';
import type { MealItem } from '../../src/core/types';

jest.mock('../../src/lib/supabase', () => ({ supabase: {} }));
jest.mock('../../src/lib/api', () => {
  const actual = jest.requireActual('../../src/lib/api');
  return {
    ApiError: actual.ApiError,
    createDraftMeal: jest.fn(),
    uploadMealPhoto: jest.fn(),
    requestEstimate: jest.fn(),
    saveDraftItems: jest.fn(),
  };
});
jest.mock('../../src/lib/image', () => ({ prepareJpeg: jest.fn() }));

const m = jest.mocked(api);
const jpeg = new Uint8Array([1, 2, 3]);
const items: MealItem[] = [{
  name: 'Chicken rice', grams: 300, per100g: { kcal: 160, proteinG: 8, carbsG: 20, fatG: 5 },
  source: 'claude', sgDishId: null, confidence: 'medium',
}];

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(prepareJpeg).mockResolvedValue(jpeg);
  m.createDraftMeal.mockResolvedValue({ id: 'meal-1' });
  m.uploadMealPhoto.mockResolvedValue('u/meal-1.jpg');
  m.requestEstimate.mockResolvedValue(items);
  m.saveDraftItems.mockResolvedValue();
});

it('photo happy path: uploading -> estimating -> ready, saves items', async () => {
  let releaseUpload!: () => void;
  let releaseEstimate!: () => void;
  m.uploadMealPhoto.mockImplementation(() => new Promise((r) => { releaseUpload = () => r('p'); }));
  m.requestEstimate.mockImplementation(() => new Promise((r) => { releaseEstimate = () => r(items); }));
  const { result } = await renderHook(() => useLogMeal());
  expect(result.current.state).toBe('idle');
  let done!: Promise<void>;
  await act(async () => { done = result.current.startPhoto('file:///x.jpg', 'no sauce'); });
  expect(result.current.state).toBe('uploading');
  await act(async () => { releaseUpload(); });
  expect(result.current.state).toBe('estimating');
  await act(async () => { releaseEstimate(); await done; });
  expect(result.current.state).toBe('ready');
  expect(m.createDraftMeal).toHaveBeenCalledWith(expect.objectContaining({ hint: 'no sauce', mealType: expect.any(String), eatenAt: expect.any(Date) }));
  expect(m.uploadMealPhoto).toHaveBeenCalledWith('meal-1', jpeg);
  expect(m.requestEstimate).toHaveBeenCalledWith({ mealId: 'meal-1' });
  expect(m.saveDraftItems).toHaveBeenCalledWith('meal-1', items);
  expect(result.current.mealId).toBe('meal-1');
});

it.each([
  ['network', new api.ApiError('offline', 0, 'network')],
  ['502', new api.ApiError('bad', 502, 'model_failed')],
])('estimate failure (%s): error, keeps mealId, retry only re-estimates', async (_n, err) => {
  m.requestEstimate.mockRejectedValueOnce(err);
  const { result } = await renderHook(() => useLogMeal());
  await act(async () => { await result.current.startPhoto('file:///x.jpg'); });
  expect(result.current.state).toBe('error');
  expect(result.current.error).toBe(err);
  expect(result.current.mealId).toBe('meal-1');
  expect(result.current.canRetry).toBe(true);
  await act(async () => { await result.current.retry(); });
  expect(result.current.state).toBe('ready');
  expect(m.createDraftMeal).toHaveBeenCalledTimes(1);
  expect(m.uploadMealPhoto).toHaveBeenCalledTimes(1);
  expect(m.requestEstimate).toHaveBeenCalledTimes(2);
  expect(prepareJpeg).toHaveBeenCalledTimes(1);
  expect(m.saveDraftItems).toHaveBeenCalledTimes(1);
});

it('429 daily_cap: error code surfaced and retry disabled', async () => {
  m.requestEstimate.mockRejectedValue(new api.ApiError('cap', 429, 'daily_cap'));
  const { result } = await renderHook(() => useLogMeal());
  await act(async () => { await result.current.startPhoto('file:///x.jpg'); });
  expect(result.current.error?.code).toBe('daily_cap');
  expect(result.current.canRetry).toBe(false);
  await act(async () => { await result.current.retry(); });
  expect(m.requestEstimate).toHaveBeenCalledTimes(1);
  expect(result.current.state).toBe('error');
});

it('upload failure: retry re-uploads same bytes, no new draft', async () => {
  m.uploadMealPhoto.mockRejectedValueOnce(new api.ApiError('offline', 0, 'network'));
  const { result } = await renderHook(() => useLogMeal());
  await act(async () => { await result.current.startPhoto('file:///x.jpg'); });
  expect(result.current.state).toBe('error');
  expect(m.requestEstimate).not.toHaveBeenCalled();
  await act(async () => { await result.current.retry(); });
  expect(result.current.state).toBe('ready');
  expect(m.createDraftMeal).toHaveBeenCalledTimes(1);
  expect(m.uploadMealPhoto).toHaveBeenCalledTimes(2);
  expect(m.uploadMealPhoto).toHaveBeenLastCalledWith('meal-1', jpeg);
  expect(prepareJpeg).toHaveBeenCalledTimes(1);
});

it('draft creation failure: retry creates the draft (none existed)', async () => {
  m.createDraftMeal.mockRejectedValueOnce(new api.ApiError('x', 500, 'unknown'));
  const { result } = await renderHook(() => useLogMeal());
  await act(async () => { await result.current.startPhoto('file:///x.jpg'); });
  expect(result.current.mealId).toBeNull();
  await act(async () => { await result.current.retry(); });
  expect(result.current.state).toBe('ready');
  expect(m.createDraftMeal).toHaveBeenCalledTimes(2);
});

it('save failure: retry only re-saves the already estimated items', async () => {
  m.saveDraftItems.mockRejectedValueOnce(new api.ApiError('x', 500, 'unknown'));
  const { result } = await renderHook(() => useLogMeal());
  await act(async () => { await result.current.startPhoto('file:///x.jpg'); });
  expect(result.current.state).toBe('error');
  await act(async () => { await result.current.retry(); });
  expect(result.current.state).toBe('ready');
  expect(m.requestEstimate).toHaveBeenCalledTimes(1);
  expect(m.saveDraftItems).toHaveBeenCalledTimes(2);
});

it('image preparation failure surfaces an error without creating a draft', async () => {
  jest.mocked(prepareJpeg).mockRejectedValueOnce(new Error('bad image'));
  const { result } = await renderHook(() => useLogMeal());
  await act(async () => { await result.current.startPhoto('file:///x.jpg'); });
  expect(result.current.state).toBe('error');
  expect(result.current.error?.message).toBe('bad image');
  expect(m.createDraftMeal).not.toHaveBeenCalled();
});

it('text mode: draft has inputText, estimate gets text with hint appended', async () => {
  const { result } = await renderHook(() => useLogMeal());
  await act(async () => { await result.current.startText('  two eggs  ', 'fried'); });
  expect(m.createDraftMeal).toHaveBeenCalledWith(expect.objectContaining({ inputText: 'two eggs', hint: 'fried' }));
  expect(m.uploadMealPhoto).not.toHaveBeenCalled();
  expect(m.requestEstimate).toHaveBeenCalledWith({ text: 'two eggs\nfried' });
  expect(m.saveDraftItems).toHaveBeenCalledWith('meal-1', items);
  expect(result.current.state).toBe('ready');
});

it('text mode without hint sends bare text; empty text is rejected before any call', async () => {
  const { result } = await renderHook(() => useLogMeal());
  await act(async () => { await result.current.startText('   '); });
  expect(result.current.state).toBe('error');
  expect(result.current.error?.code).toBe('empty_text');
  expect(m.createDraftMeal).not.toHaveBeenCalled();
  await act(async () => { await result.current.startText('rice'); });
  expect(m.requestEstimate).toHaveBeenCalledWith({ text: 'rice' });
});

it('text mode estimate failure: retry re-estimates only', async () => {
  m.requestEstimate.mockRejectedValueOnce(new api.ApiError('x', 502, 'model_failed'));
  const { result } = await renderHook(() => useLogMeal());
  await act(async () => { await result.current.startText('rice'); });
  await act(async () => { await result.current.retry(); });
  expect(m.createDraftMeal).toHaveBeenCalledTimes(1);
  expect(m.requestEstimate).toHaveBeenCalledTimes(2);
  expect(m.requestEstimate).toHaveBeenLastCalledWith({ text: 'rice' });
});
