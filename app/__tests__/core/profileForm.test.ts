import { validateProfileForm, type ProfileFormFields } from '../../src/core/profileForm';

const today = new Date(2026, 10, 28);
const ok: ProfileFormFields = { height: '175', birthDate: '1990-05-17', weight: '70', rate: '0.5' };

describe('validateProfileForm', () => {
  it('accepts valid fields', () => {
    expect(validateProfileForm(ok, today)).toEqual({});
  });
  it.each([['99'], ['251'], ['abc'], ['']])('rejects height %s', (height) => {
    expect(validateProfileForm({ ...ok, height }, today).height).toBeDefined();
  });
  it.each([['1990-02-30'], ['17/05/1990'], ['2027-01-01'], ['2026-11-28'], ['2015-01-01'], ['']])(
    'rejects birth date %s', (birthDate) => {
      expect(validateProfileForm({ ...ok, birthDate }, today).birthDate).toBeDefined();
    });
  it('accepts someone who turned 13 today', () => {
    expect(validateProfileForm({ ...ok, birthDate: '2013-11-28' }, today).birthDate).toBeUndefined();
  });
  it.each([['19'], ['401'], ['x']])('rejects weight %s', (weight) => {
    expect(validateProfileForm({ ...ok, weight }, today).weight).toBeDefined();
  });
  it.each([['-0.1'], ['1.1'], ['x'], ['']])('rejects rate %s', (rate) => {
    expect(validateProfileForm({ ...ok, rate }, today).rate).toBeDefined();
  });
});
