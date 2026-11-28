import { decideRoute } from '../../src/core/route';

const session = { user: { id: 'u' } };

describe('decideRoute', () => {
  it('sends signed-out users to sign-in', () => {
    expect(decideRoute({ session: null, allowed: false, hasProfile: false, hasWeight: false })).toBe('/sign-in');
  });
  it('sends non-allowlisted users to not-allowed', () => {
    expect(decideRoute({ session, allowed: false, hasProfile: true, hasWeight: true })).toBe('/not-allowed');
  });
  it('sends users missing a profile to onboarding', () => {
    expect(decideRoute({ session, allowed: true, hasProfile: false, hasWeight: true })).toBe('/(tabs)/profile');
  });
  it('sends users missing a weight to onboarding', () => {
    expect(decideRoute({ session, allowed: true, hasProfile: true, hasWeight: false })).toBe('/(tabs)/profile');
  });
  it('sends complete users to today', () => {
    expect(decideRoute({ session, allowed: true, hasProfile: true, hasWeight: true })).toBe('/(tabs)/today');
  });
});
