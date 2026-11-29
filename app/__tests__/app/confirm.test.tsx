import { Alert } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import Confirm from '../../src/app/log/confirm/[mealId]';
import * as api from '../../src/lib/api';
import type { MealItem } from '../../src/core/types';

jest.mock('../../src/lib/api', () => ({
  ...jest.requireActual('../../src/lib/api'),
  getMeal: jest.fn(),
  confirmMeal: jest.fn(),
  deleteMeal: jest.fn(),
  requestEstimate: jest.fn(),
  saveDraftItems: jest.fn(),
}));
jest.mock('../../src/lib/supabase', () => ({ supabase: {} }));
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace }),
  useLocalSearchParams: () => ({ mealId: 'm1' }),
}));

const mocked = jest.mocked(api);

const rice: MealItem = {
  id: 'i1', name: 'Chicken rice', grams: 300, per100g: { kcal: 150, proteinG: 5, carbsG: 20, fatG: 4 },
  source: 'sgfoodid', sgDishId: 7, confidence: 'high',
};
const egg: MealItem = {
  id: 'i2', name: 'Fried egg', grams: 50, per100g: { kcal: 200, proteinG: 13, carbsG: 1, fatG: 15 },
  source: 'claude', sgDishId: null, confidence: 'low',
};
const meal = (over: Partial<api.Meal> = {}): api.Meal => ({
  id: 'm1', eatenAt: new Date(2026, 10, 28, 12), mealType: 'lunch', photoPath: 'u/m1.jpg', hint: null, inputText: null, status: 'draft', ...over,
});

function load(items: MealItem[], m = meal(), photoUrl: string | null = 'https://signed/photo.jpg') {
  mocked.getMeal.mockResolvedValue({ meal: m, items, photoUrl });
}

beforeEach(() => {
  jest.resetAllMocks();
  mocked.confirmMeal.mockResolvedValue(undefined);
  mocked.deleteMeal.mockResolvedValue(undefined);
});

it('shows each item with name, grams, kcal and a source badge, plus the photo', async () => {
  load([rice, egg]);
  await render(<Confirm />);
  expect(await screen.findByText('Chicken rice')).toBeTruthy();
  expect(screen.getByDisplayValue('300')).toBeTruthy();
  expect(screen.getByText('450 kcal')).toBeTruthy();
  expect(screen.getByText('HPB')).toBeTruthy();
  expect(screen.getByText('Fried egg')).toBeTruthy();
  expect(screen.getByDisplayValue('50')).toBeTruthy();
  expect(screen.getByText('100 kcal')).toBeTruthy();
  expect(screen.getByText('Estimate')).toBeTruthy();
  expect(screen.getByText('Total: 550 kcal')).toBeTruthy();
  expect(screen.getAllByText('Check this portion')).toHaveLength(1);
  expect(screen.getByLabelText('Meal photo').props.source).toEqual({ uri: 'https://signed/photo.jpg' });
});

it('shows a Manual badge for manual items', async () => {
  load([{ ...rice, source: 'manual', sgDishId: null, confidence: null }]);
  await render(<Confirm />);
  expect(await screen.findByText('Manual')).toBeTruthy();
});

it('1½× on a 300 g item shows 450 g and updates the total', async () => {
  load([rice]);
  await render(<Confirm />);
  await screen.findByText('Chicken rice');
  await fireEvent.press(screen.getByText('1½×'));
  expect(screen.getByDisplayValue('450')).toBeTruthy();
  expect(screen.getByText('675 kcal')).toBeTruthy();
  expect(screen.getByText('Total: 675 kcal')).toBeTruthy();
});

it('multiplier bases stay at load-time grams, per item, after a removal', async () => {
  load([rice, egg]);
  await render(<Confirm />);
  await screen.findByText('Chicken rice');
  await fireEvent.press(screen.getByLabelText('Remove Chicken rice'));
  await fireEvent.press(screen.getByText('2×'));
  expect(screen.getByDisplayValue('100')).toBeTruthy();
  await fireEvent.press(screen.getByText('1×'));
  expect(screen.getByDisplayValue('50')).toBeTruthy();
});

it('typing 0 or garbage in grams leaves the previous value in totals', async () => {
  load([rice]);
  await render(<Confirm />);
  await screen.findByText('Chicken rice');
  const field = screen.getByLabelText('Grams for Chicken rice');
  await fireEvent.changeText(field, '0');
  expect(screen.getByText('Total: 450 kcal')).toBeTruthy();
  await fireEvent.changeText(field, '');
  expect(screen.getByText('Total: 450 kcal')).toBeTruthy();
  await fireEvent.changeText(field, '6000');
  expect(screen.getByText('Total: 450 kcal')).toBeTruthy();
  await fireEvent.changeText(field, '200');
  expect(screen.getByText('Total: 300 kcal')).toBeTruthy();
  await fireEvent(field, 'blur');
  expect(screen.getByDisplayValue('200')).toBeTruthy();
});

it('reverts an invalid grams field to the last valid value on blur', async () => {
  load([rice]);
  await render(<Confirm />);
  await screen.findByText('Chicken rice');
  const field = screen.getByLabelText('Grams for Chicken rice');
  await fireEvent.changeText(field, '0');
  await fireEvent(field, 'blur');
  expect(screen.getByDisplayValue('300')).toBeTruthy();
});

it('Remove drops the item', async () => {
  load([rice, egg]);
  await render(<Confirm />);
  await screen.findByText('Chicken rice');
  await fireEvent.press(screen.getByLabelText('Remove Chicken rice'));
  expect(screen.queryByText('Chicken rice')).toBeNull();
  expect(screen.getByText('Total: 100 kcal')).toBeTruthy();
});

it('Add item with name, grams and kcal appends a manual item', async () => {
  load([rice]);
  await render(<Confirm />);
  await screen.findByText('Chicken rice');
  await fireEvent.press(screen.getByText('Add item'));
  await fireEvent.changeText(screen.getByLabelText('Item name'), '  Kopi  ');
  await fireEvent.changeText(screen.getByLabelText('Item grams'), '200');
  await fireEvent.changeText(screen.getByLabelText('Item kcal'), '80');
  await fireEvent.press(screen.getByText('Add'));
  expect(screen.getByText('Kopi')).toBeTruthy();
  expect(screen.getByText('Manual')).toBeTruthy();
  expect(screen.getByText('80 kcal')).toBeTruthy();
  expect(screen.getByText('Total: 530 kcal')).toBeTruthy();
});

it('disables Add until the new item is valid', async () => {
  load([rice]);
  await render(<Confirm />);
  await screen.findByText('Chicken rice');
  await fireEvent.press(screen.getByText('Add item'));
  const add = () => screen.getByRole('button', { name: 'Add' });
  expect(add().props.accessibilityState.disabled).toBe(true);
  await fireEvent.changeText(screen.getByLabelText('Item name'), 'Kopi');
  await fireEvent.changeText(screen.getByLabelText('Item grams'), '0');
  await fireEvent.changeText(screen.getByLabelText('Item kcal'), '80');
  expect(add().props.accessibilityState.disabled).toBe(true);
  await fireEvent.changeText(screen.getByLabelText('Item grams'), '5001');
  expect(add().props.accessibilityState.disabled).toBe(true);
  await fireEvent.changeText(screen.getByLabelText('Item grams'), '200');
  await fireEvent.changeText(screen.getByLabelText('Item kcal'), '-1');
  expect(add().props.accessibilityState.disabled).toBe(true);
  await fireEvent.changeText(screen.getByLabelText('Item kcal'), '');
  expect(add().props.accessibilityState.disabled).toBe(true);
  await fireEvent.changeText(screen.getByLabelText('Item kcal'), '0');
  expect(add().props.accessibilityState.disabled).toBe(false);
  await fireEvent.changeText(screen.getByLabelText('Item name'), '   ');
  expect(add().props.accessibilityState.disabled).toBe(true);
});

it('an empty list shows the empty state with Add, and Looks right is disabled', async () => {
  load([]);
  await render(<Confirm />);
  expect(await screen.findByText('No items found — add one')).toBeTruthy();
  expect(screen.getByText('Add item')).toBeTruthy();
  expect(screen.getByText('Total: 0 kcal')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Looks right' }).props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(screen.getByText('Looks right'));
  expect(mocked.confirmMeal).not.toHaveBeenCalled();
});

it('defaults the meal type to the stored value and lets it change', async () => {
  load([rice], meal({ mealType: 'lunch' }));
  await render(<Confirm />);
  await screen.findByText('Chicken rice');
  const sel = (name: string) => screen.getByRole('button', { name }).props.accessibilityState.selected;
  expect(sel('Lunch')).toBe(true);
  expect(sel('Dinner')).toBe(false);
  await fireEvent.press(screen.getByText('Dinner'));
  expect(sel('Dinner')).toBe(true);
  expect(sel('Lunch')).toBe(false);
  await fireEvent.press(screen.getByText('Looks right'));
  await waitFor(() => expect(mocked.confirmMeal).toHaveBeenCalledWith('m1', [rice], 'dinner'));
});

it('Looks right calls confirmMeal with edited items and navigates to Today', async () => {
  load([rice]);
  await render(<Confirm />);
  await screen.findByText('Chicken rice');
  await fireEvent.press(screen.getByText('1½×'));
  await fireEvent.press(screen.getByText('Looks right'));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/(tabs)/today'));
  expect(mocked.confirmMeal).toHaveBeenCalledWith('m1', [{ ...rice, grams: 450 }], 'lunch');
});

it('keeps the screen state and shows the error when confirming fails', async () => {
  load([rice]);
  mocked.confirmMeal.mockRejectedValue(new api.ApiError('boom', 500, 'x'));
  await render(<Confirm />);
  await screen.findByText('Chicken rice');
  await fireEvent.press(screen.getByText('1½×'));
  await fireEvent.press(screen.getByText('Looks right'));
  expect(await screen.findByText(/Could not save/)).toBeTruthy();
  expect(mockReplace).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue('450')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Looks right' }).props.accessibilityState.disabled).toBeFalsy();
});

it('ignores a second Looks right press while saving', async () => {
  load([rice]);
  let release: () => void = () => {};
  mocked.confirmMeal.mockReturnValue(new Promise<void>((r) => { release = r; }));
  await render(<Confirm />);
  await screen.findByText('Chicken rice');
  await fireEvent.press(screen.getByText('Looks right'));
  await fireEvent.press(screen.getByText('Looks right'));
  await fireEvent.press(screen.getByText('Discard'));
  expect(mocked.confirmMeal).toHaveBeenCalledTimes(1);
  expect(mocked.deleteMeal).not.toHaveBeenCalled();
  release();
  await waitFor(() => expect(mockReplace).toHaveBeenCalled());
});

describe('Discard', () => {
  it('confirms via Alert, then calls deleteMeal and goes to Today', async () => {
    load([rice]);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await render(<Confirm />);
    await screen.findByText('Chicken rice');
    await fireEvent.press(screen.getByText('Discard'));
    expect(mocked.deleteMeal).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0][2]!;
    await act(async () => { buttons.find((b) => b.style === 'destructive')!.onPress!(); });
    await waitFor(() => expect(mocked.deleteMeal).toHaveBeenCalledWith('m1'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/(tabs)/today'));
    alert.mockRestore();
  });

  it('does nothing if the alert is cancelled', async () => {
    load([rice]);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await render(<Confirm />);
    await screen.findByText('Chicken rice');
    await fireEvent.press(screen.getByText('Discard'));
    const cancel = alert.mock.calls[0][2]!.find((b) => b.style === 'cancel')!;
    cancel.onPress?.();
    expect(mocked.deleteMeal).not.toHaveBeenCalled();
    alert.mockRestore();
  });
});

it('shows Meal not found with a back action on a 404', async () => {
  mocked.getMeal.mockRejectedValue(new api.ApiError('Meal not found', 404, 'not_found'));
  await render(<Confirm />);
  expect(await screen.findByText('Meal not found')).toBeTruthy();
  await fireEvent.press(screen.getByText('Back to Today'));
  expect(mockReplace).toHaveBeenCalledWith('/(tabs)/today');
});

it('shows a retryable error for other load failures', async () => {
  mocked.getMeal.mockRejectedValueOnce(new api.ApiError('down', 0, 'network'));
  load([rice]);
  await render(<Confirm />);
  expect(await screen.findByText(/Could not load/)).toBeTruthy();
  await fireEvent.press(screen.getByText('Retry'));
  expect(await screen.findByText('Chicken rice')).toBeTruthy();
});

describe('re-estimating a stranded draft', () => {
  const estimateButton = () => screen.queryByRole('button', { name: 'Estimate' });

  it('a zero-item photo draft shows Estimate; pressing it estimates, saves and renders the items', async () => {
    mocked.getMeal
      .mockResolvedValueOnce({ meal: meal(), items: [], photoUrl: null })
      .mockResolvedValueOnce({ meal: meal(), items: [rice], photoUrl: null });
    mocked.requestEstimate.mockResolvedValue([rice]);
    mocked.saveDraftItems.mockResolvedValue(undefined);
    await render(<Confirm />);
    expect(await screen.findByText('No items found — add one')).toBeTruthy();
    await fireEvent.press(estimateButton()!);
    expect(await screen.findByText('Chicken rice')).toBeTruthy();
    expect(mocked.requestEstimate).toHaveBeenCalledWith({ mealId: 'm1' });
    expect(mocked.saveDraftItems).toHaveBeenCalledWith('m1', [rice]);
    expect(mocked.getMeal).toHaveBeenCalledTimes(2);
    expect(estimateButton()).toBeNull();
  });

  it('shows progress and disables the buttons while estimating', async () => {
    load([], meal());
    let resolve!: (items: MealItem[]) => void;
    mocked.requestEstimate.mockReturnValue(new Promise((r) => { resolve = r; }));
    await render(<Confirm />);
    await fireEvent.press((await screen.findByRole('button', { name: 'Estimate' })));
    expect(screen.getByText('Estimating…')).toBeTruthy();
    expect(estimateButton()!.props.accessibilityState.disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Discard' }).props.accessibilityState.disabled).toBe(true);
    await act(async () => { resolve([]); });
    expect(screen.queryByText('Estimating…')).toBeNull();
  });

  it('a text draft re-sends the text plus hint', async () => {
    load([], meal({ photoPath: null, inputText: '2 slices kaya toast', hint: 'no butter' }), null);
    mocked.requestEstimate.mockResolvedValue([]);
    await render(<Confirm />);
    await fireEvent.press((await screen.findByRole('button', { name: 'Estimate' })));
    await waitFor(() => expect(mocked.requestEstimate).toHaveBeenCalledWith({ text: '2 slices kaya toast\nno butter' }));
  });

  it('a text draft without a hint sends the text alone', async () => {
    load([], meal({ photoPath: null, inputText: 'kopi o' }), null);
    mocked.requestEstimate.mockResolvedValue([]);
    await render(<Confirm />);
    await fireEvent.press((await screen.findByRole('button', { name: 'Estimate' })));
    await waitFor(() => expect(mocked.requestEstimate).toHaveBeenCalledWith({ text: 'kopi o' }));
  });

  it('an empty estimate keeps the empty state and stops offering Estimate', async () => {
    load([], meal());
    mocked.requestEstimate.mockResolvedValue([]);
    await render(<Confirm />);
    await fireEvent.press((await screen.findByRole('button', { name: 'Estimate' })));
    await waitFor(() => expect(estimateButton()).toBeNull());
    expect(screen.getByText('No items found — add one')).toBeTruthy();
    expect(mocked.saveDraftItems).not.toHaveBeenCalled();
  });

  it('a 429 daily_cap shows the cap message and hides the button', async () => {
    load([], meal());
    mocked.requestEstimate.mockRejectedValue(new api.ApiError('cap', 429, 'daily_cap'));
    await render(<Confirm />);
    await fireEvent.press((await screen.findByRole('button', { name: 'Estimate' })));
    expect(await screen.findByText(/today's limit of 30 estimates/)).toBeTruthy();
    expect(estimateButton()).toBeNull();
    expect(mocked.saveDraftItems).not.toHaveBeenCalled();
  });

  it('other errors show the error and keep the button for a retry', async () => {
    load([], meal());
    mocked.requestEstimate
      .mockRejectedValueOnce(new api.ApiError('bad', 502, 'model_failed'))
      .mockResolvedValueOnce([rice]);
    mocked.saveDraftItems.mockResolvedValue(undefined);
    await render(<Confirm />);
    await fireEvent.press((await screen.findByRole('button', { name: 'Estimate' })));
    expect(await screen.findByText(/could not read this meal/)).toBeTruthy();
    expect(estimateButton()!.props.accessibilityState.disabled).toBe(false);
    mocked.getMeal.mockResolvedValue({ meal: meal(), items: [rice], photoUrl: null });
    await fireEvent.press(estimateButton()!);
    expect(await screen.findByText('Chicken rice')).toBeTruthy();
    expect(mocked.requestEstimate).toHaveBeenCalledTimes(2);
  });

  it('a confirmed meal with zero items does not offer Estimate', async () => {
    load([], meal({ status: 'confirmed' }));
    await render(<Confirm />);
    expect(await screen.findByText('No items found — add one')).toBeTruthy();
    expect(estimateButton()).toBeNull();
  });

  it('a draft with items does not offer Estimate', async () => {
    load([rice]);
    await render(<Confirm />);
    expect(await screen.findByText('Chicken rice')).toBeTruthy();
    expect(estimateButton()).toBeNull();
  });
});
