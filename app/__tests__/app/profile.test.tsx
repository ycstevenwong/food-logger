import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import Profile from '../../src/app/(tabs)/profile';
import * as api from '../../src/lib/api';
import { calculateTargets } from '../../src/core/targets';
import type { Profile as P } from '../../src/core/types';

jest.mock('../../src/lib/api');
jest.mock('../../src/lib/supabase', () => ({ supabase: {} }));
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: jest.fn() }) }));
// Freeze only Date; real timers keep RNTL's async utilities working.
jest.useFakeTimers({
  now: new Date(2026, 10, 28, 12),
  doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setTimeout', 'clearTimeout', 'setInterval',
    'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback',
    'cancelIdleCallback', 'hrtime', 'performance', 'queueMicrotask'],
});

const mocked = jest.mocked(api);
const saved: P = {
  heightCm: 175, birthDate: '1990-05-17', sex: 'male',
  activityLevel: 'moderate', goal: 'lose', rateKgPerWeek: 0.5,
};

function expected(kg: number) {
  return calculateTargets(saved, kg, new Date(2026, 10, 28, 12));
}

beforeEach(() => {
  jest.resetAllMocks();
  mocked.getProfile.mockResolvedValue(saved);
  mocked.latestWeight.mockResolvedValue(80);
  mocked.logWeight.mockResolvedValue(undefined);
  mocked.saveProfile.mockResolvedValue(undefined);
});

it('shows computed targets for the saved profile and weight', async () => {
  await render(<Profile />);
  const t = expected(80);
  expect(await screen.findByText(`${t.kcal} kcal`)).toBeTruthy();
  expect(screen.getByText(`${t.proteinG} g protein`)).toBeTruthy();
  expect(screen.getByText(`${t.carbsG} g carbs`)).toBeTruthy();
  expect(screen.getByText(`${t.fatG} g fat`)).toBeTruthy();
});

it('recomputes targets after logging a new weight without reload', async () => {
  await render(<Profile />);
  await screen.findByText(`${expected(80).kcal} kcal`);
  await fireEvent.changeText(screen.getByLabelText('Weight (kg)'), '70');
  await fireEvent.press(screen.getByText('Log weight'));
  expect(await screen.findByText(`${expected(70).kcal} kcal`)).toBeTruthy();
  expect(screen.getByText(`${expected(70).proteinG} g protein`)).toBeTruthy();
  expect(mocked.logWeight).toHaveBeenCalledWith(70);
});

it('updates targets live as profile fields change', async () => {
  await render(<Profile />);
  await screen.findByText(`${expected(80).kcal} kcal`);
  await fireEvent.changeText(screen.getByLabelText('Height (cm)'), '185');
  const t = calculateTargets({ ...saved, heightCm: 185 }, 80, new Date(2026, 10, 28, 12));
  expect(await screen.findByText(`${t.kcal} kcal`)).toBeTruthy();
});

it('shows inline errors and disables saving for invalid input', async () => {
  await render(<Profile />);
  await screen.findByText(`${expected(80).kcal} kcal`);
  await fireEvent.changeText(screen.getByLabelText('Height (cm)'), '50');
  expect(await screen.findByText('Height must be 100-250 cm')).toBeTruthy();
  await fireEvent.press(screen.getByText('Save profile'));
  expect(screen.queryByText(/kcal$/)).toBeNull();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save profile' })).toBeDisabled());
  expect(mocked.saveProfile).not.toHaveBeenCalled();
});

it('rejects an out-of-range weight inline', async () => {
  await render(<Profile />);
  await screen.findByText(`${expected(80).kcal} kcal`);
  await fireEvent.changeText(screen.getByLabelText('Weight (kg)'), '10');
  expect(await screen.findByText('Weight must be 20-400 kg')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Log weight' })).toBeDisabled();
});

it('saves the profile', async () => {
  await render(<Profile />);
  await screen.findByText(`${expected(80).kcal} kcal`);
  await fireEvent.press(screen.getByText('Save profile'));
  await waitFor(() => expect(mocked.saveProfile).toHaveBeenCalledWith(saved));
  expect(await screen.findByText('Profile saved')).toBeTruthy();
});

it('shows an error when saving fails', async () => {
  mocked.saveProfile.mockRejectedValue(new Error('boom'));
  await render(<Profile />);
  await screen.findByText(`${expected(80).kcal} kcal`);
  await fireEvent.press(screen.getByText('Save profile'));
  expect(await screen.findByText('Could not save: boom')).toBeTruthy();
});
