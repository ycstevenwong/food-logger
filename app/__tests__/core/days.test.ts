import { localDayRange } from '../../src/core/days';

it('runs under Asia/Singapore (UTC+8)', () => {
  expect(new Date(2026, 10, 28).getTimezoneOffset()).toBe(-480);
});

it('returns local midnight to the next local midnight', () => {
  const { start, end } = localDayRange(new Date(2026, 10, 28, 15, 45));
  expect(start.toISOString()).toBe('2026-11-27T16:00:00.000Z');
  expect(end.toISOString()).toBe('2026-11-28T16:00:00.000Z');
});

it('puts a 23:30 SGT meal inside 28 Nov and outside 29 Nov (half-open)', () => {
  const meal = new Date('2026-11-28T15:30:00Z');
  const d28 = localDayRange(new Date(2026, 10, 28));
  const d29 = localDayRange(new Date(2026, 10, 29));
  expect(meal >= d28.start && meal < d28.end).toBe(true);
  expect(meal >= d29.start && meal < d29.end).toBe(false);
  expect(d28.end.getTime()).toBe(d29.start.getTime());
});
