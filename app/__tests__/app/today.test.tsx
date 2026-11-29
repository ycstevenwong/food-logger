import { AppState } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import Today from '../../src/app/(tabs)/today';
import * as api from '../../src/lib/api';
import type { MealItem } from '../../src/core/types';

jest.mock('../../src/lib/api', () => ({
  ...jest.requireActual('../../src/lib/api'),
  listMealsForDay: jest.fn(),
  getProfile: jest.fn(),
  latestWeight: jest.fn(),
}));
jest.mock('../../src/lib/supabase', () => ({ supabase: {} }));
jest.mock('../../src/core/targets', () => ({
  calculateTargets: () => ({ bmr: 1600, tdee: 2200, kcal: 2000, proteinG: 120, carbsG: 250, fatG: 55 }),
}));
const mockPush = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = require('react');
  const { Text } = require('react-native');
  return {
    useRouter: () => ({ push: mockPush }),
    useFocusEffect: (cb: () => void | (() => void)) => useEffect(cb, [cb]),
    Link: ({ href, children, ...rest }: { href: string; children: unknown }) => <Text {...rest} href={href}>{children}</Text>,
  };
});

const mocked = jest.mocked(api);
let activate: () => void = () => {};

const item = (kcal: number, p: number, c: number, f: number): MealItem => ({
  name: 'x', grams: 100, per100g: { kcal, proteinG: p, carbsG: c, fatG: f }, source: 'manual', sgDishId: null, confidence: null,
});
const meal = (id: string, status: 'draft' | 'confirmed', hour: number, mealType: api.Meal['mealType'] = 'lunch'): api.Meal => ({
  id, eatenAt: new Date(2026, 10, 28, hour, 5), mealType, photoPath: null, hint: null, inputText: null, status,
});

const rows = [
  { meal: meal('m1', 'confirmed', 8, 'breakfast'), items: [item(300, 10, 40, 8)], thumbUrl: 'https://s/m1.jpg' },
  { meal: meal('m2', 'confirmed', 12), items: [item(450, 20, 50, 12)], thumbUrl: null },
  { meal: meal('m3', 'draft', 19, 'dinner'), items: [item(900, 50, 90, 30)], thumbUrl: null },
];

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, cb: (s: string) => void) => {
    activate = () => cb('active');
    return { remove: jest.fn() };
  }) as never);
  mocked.listMealsForDay.mockResolvedValue(rows);
  mocked.getProfile.mockResolvedValue({
    heightCm: 175, birthDate: '1990-05-17', sex: 'male', activityLevel: 'light', goal: 'maintain', rateKgPerWeek: 0,
  });
  mocked.latestWeight.mockResolvedValue(70);
});

it('shows confirmed totals against targets, excluding drafts', async () => {
  await render(<Today />);
  expect(await screen.findByText('1,250')).toBeTruthy();
  expect(screen.getByText('kcal left of 2,000')).toBeTruthy();
  expect(screen.getByText('30 / 120 g')).toBeTruthy();
  expect(screen.getByText('90 / 250 g')).toBeTruthy();
  expect(screen.getByText('20 / 55 g')).toBeTruthy();
});

it('renders the timeline rows with time, meal type, kcal, thumbnail or icon', async () => {
  await render(<Today />);
  expect(await screen.findByText('Breakfast')).toBeTruthy();
  expect(screen.getByText('08:05')).toBeTruthy();
  expect(screen.getByText('300 kcal')).toBeTruthy();
  expect(screen.getByLabelText('Meal thumbnail').props.source).toEqual({ uri: 'https://s/m1.jpg' });
  expect(screen.getByText('12:05')).toBeTruthy();
  expect(screen.getByText('450 kcal')).toBeTruthy();
  expect(screen.getByText('🍱')).toBeTruthy();
});

it('marks drafts "Needs review" and opens the confirm screen from them', async () => {
  await render(<Today />);
  const chip = await screen.findByText('Needs review');
  expect(screen.queryByText('900 kcal')).toBeNull();
  await fireEvent.press(chip);
  expect(mockPush).toHaveBeenCalledWith('/log/confirm/m3');
});

it('opens a confirmed meal in the confirm screen', async () => {
  await render(<Today />);
  await fireEvent.press(await screen.findByText('450 kcal'));
  expect(mockPush).toHaveBeenCalledWith('/log/confirm/m2');
});

it('has a + link to capture', async () => {
  await render(<Today />);
  expect(screen.getByLabelText('Log a meal').props.href).toBe('/log/capture');
});

it('navigates days with prev/next; next is disabled on today', async () => {
  await render(<Today />);
  await screen.findByText('Breakfast');
  expect(screen.getByText('Today')).toBeTruthy();
  const next = screen.getByLabelText('Next day');
  expect(next.props.accessibilityState).toMatchObject({ disabled: true });
  await fireEvent.press(next);
  expect(screen.getByText('Today')).toBeTruthy();

  await fireEvent.press(screen.getByLabelText('Previous day'));
  await waitFor(() => expect(mocked.listMealsForDay).toHaveBeenCalledTimes(2));
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  expect(mocked.listMealsForDay.mock.calls[1][0].getDate()).toBe(yesterday.getDate());
  expect(screen.queryByText('Today')).toBeNull();
  expect(screen.getByLabelText('Next day').props.accessibilityState).toMatchObject({ disabled: false });

  await fireEvent.press(screen.getByLabelText('Next day'));
  expect(await screen.findByText('Today')).toBeTruthy();
});

it('shows totals without targets when the profile is missing', async () => {
  mocked.getProfile.mockResolvedValue(null);
  await render(<Today />);
  expect(await screen.findByText('750')).toBeTruthy();
  expect(screen.getByText(/^kcal eaten/)).toBeTruthy();
  expect(screen.getByText('30 g')).toBeTruthy();
});

it('shows how far over the calorie target the day is', async () => {
  mocked.listMealsForDay.mockResolvedValue([
    { meal: { id: 'big', mealType: 'dinner', eatenAt: new Date(2026, 10, 28, 19, 0), status: 'confirmed' }, items: [item(2300, 0, 0, 0)], thumbUrl: null },
  ] as never);
  await render(<Today />);
  expect(await screen.findByText('300')).toBeTruthy();
  expect(screen.getByText('kcal over 2,000')).toBeTruthy();
});

it('shows a load error with Retry that reloads', async () => {
  mocked.listMealsForDay.mockRejectedValueOnce(new Error('boom'));
  await render(<Today />);
  expect(await screen.findByText('boom')).toBeTruthy();
  await fireEvent.press(screen.getByText('Retry'));
  expect(await screen.findByText('kcal left of 2,000')).toBeTruthy();
  expect(screen.queryByText('boom')).toBeNull();
});

describe('across midnight', () => {
  beforeEach(() => {
    jest.useFakeTimers({
      now: new Date(2026, 10, 28, 22, 0),
      doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask'],
    });
  });
  afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

  it('moves to the new today on resume when following today', async () => {
    await render(<Today />);
    await screen.findByText('Breakfast');
    jest.setSystemTime(new Date(2026, 10, 29, 9, 0));
    await act(async () => activate());
    await waitFor(() => expect(mocked.listMealsForDay).toHaveBeenCalledTimes(2));
    const arg = mocked.listMealsForDay.mock.calls[1][0];
    expect([arg.getMonth(), arg.getDate()]).toEqual([10, 29]);
    expect(screen.getByText('Today')).toBeTruthy();
    expect(screen.getByLabelText('Next day').props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('leaves a past day selected across midnight', async () => {
    await render(<Today />);
    await screen.findByText('Breakfast');
    await fireEvent.press(screen.getByLabelText('Previous day'));
    await waitFor(() => expect(mocked.listMealsForDay).toHaveBeenCalledTimes(2));
    jest.setSystemTime(new Date(2026, 10, 29, 9, 0));
    await act(async () => activate());
    expect(mocked.listMealsForDay).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Fri, 27 Nov')).toBeTruthy();
  });
});
