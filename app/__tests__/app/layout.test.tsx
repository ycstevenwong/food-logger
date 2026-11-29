import { AppState } from 'react-native';
import { act, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import * as api from '../../src/lib/api';
import { supabase } from '../../src/lib/supabase';

jest.mock('../../src/lib/api');
jest.mock('../../src/lib/supabase', () => ({
  supabase: { auth: { getSession: jest.fn(), onAuthStateChange: jest.fn(), signOut: jest.fn() } },
}));
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: { configure: jest.fn(), hasPlayServices: jest.fn(), signIn: jest.fn() },
}));

const mocked = jest.mocked(api);
const auth = jest.mocked(supabase.auth);
const session = { user: { id: 'u' } } as never;
const profile = {
  heightCm: 175, birthDate: '1990-05-17', sex: 'male', activityLevel: 'moderate',
  goal: 'lose', rateKgPerWeek: 0.5,
} as const;

let emitAuth: (s: unknown) => void = () => {};

function setup(opts: { session: unknown; allowed?: boolean; profile?: unknown; weight?: number | null }) {
  auth.getSession.mockResolvedValue({ data: { session: opts.session }, error: null } as never);
  auth.onAuthStateChange.mockImplementation(((cb: (e: string, s: unknown) => void) => {
    emitAuth = (s) => cb('TOKEN_REFRESHED', s);
    return { data: { subscription: { unsubscribe: jest.fn() } } };
  }) as never);
  mocked.isAllowed.mockResolvedValue(opts.allowed ?? true);
  mocked.getProfile.mockResolvedValue((opts.profile ?? null) as never);
  mocked.latestWeight.mockResolvedValue(opts.weight ?? null);
  mocked.listMealsForDay.mockResolvedValue([]);
  jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() } as never);
}

async function mount() {
  return renderRouter('./src/app', { initialUrl: '/' });
}

beforeEach(() => jest.resetAllMocks());

it('shows sign-in without a session', async () => {
  setup({ session: null });
  const screen = await mount();
  expect(await screen.findByText('Sign in with Google')).toBeTruthy();
});

it('shows not-allowed with a sign-out button for non-allowlisted users', async () => {
  setup({ session, allowed: false });
  const screen = await mount();
  expect(await screen.findByText('Sign out')).toBeTruthy();
  expect(screen.getByText(/not on the allowlist/i)).toBeTruthy();
});

it('shows onboarding profile when profile or weight is missing', async () => {
  setup({ session, profile, weight: null });
  const screen = await mount();
  expect(await screen.findByText('Set up your profile')).toBeTruthy();
});

it('shows today when profile and weight exist', async () => {
  setup({ session, profile, weight: 70 });
  const screen = await mount();
  expect(await screen.findByLabelText('Log a meal')).toBeTruthy();
});

describe('fail-closed gate', () => {
  it('shows an error and no tab content when isAllowed rejects', async () => {
    setup({ session, profile, weight: 70 });
    mocked.isAllowed.mockRejectedValue(new Error('offline'));
    const screen = await mount();
    expect(await screen.findByText(/Could not load your account: offline/)).toBeTruthy();
    expect(screen.queryByLabelText('Log a meal')).toBeNull();
    expect(screen.queryByText('Set up your profile')).toBeNull();
    expect(screen.queryByText('Profile')).toBeNull();
  });

  it('returns to sign-in when the session ends', async () => {
    setup({ session, profile, weight: 70 });
    const screen = await mount();
    expect(await screen.findByLabelText('Log a meal')).toBeTruthy();
    await act(async () => emitAuth(null));
    expect(await screen.findByText('Sign in with Google')).toBeTruthy();
    expect(screen.queryByLabelText('Log a meal')).toBeNull();
  });

  it('shows not-allowed when a new session is no longer allowlisted', async () => {
    setup({ session, profile, weight: 70 });
    const screen = await mount();
    expect(await screen.findByLabelText('Log a meal')).toBeTruthy();
    mocked.isAllowed.mockResolvedValue(false);
    await act(async () => emitAuth({ user: { id: 'u2' } }));
    expect(await screen.findByText('Sign out')).toBeTruthy();
    expect(screen.queryByLabelText('Log a meal')).toBeNull();
  });
});

describe('route guards', () => {
  it('never renders today when deep-linked while signed out', async () => {
    setup({ session: null });
    const screen = renderRouter('./src/app', { initialUrl: '/(tabs)/today' });
    const r = await screen;
    expect(await r.findByText('Sign in with Google')).toBeTruthy();
    expect(r.queryByLabelText('Log a meal')).toBeNull();
  });

  it('sends an onboarding user back to profile when navigating to today', async () => {
    setup({ session, profile, weight: null });
    const screen = await mount();
    expect(await screen.findByText('Set up your profile')).toBeTruthy();
    await act(async () => router.navigate('/(tabs)/today'));
    await waitFor(() => expect(screen.queryByLabelText('Log a meal')).toBeNull());
    expect(screen.getByText('Set up your profile')).toBeTruthy();
  });
});
