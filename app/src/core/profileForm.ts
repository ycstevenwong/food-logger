import { ageOn } from './targets';

export interface ProfileFormFields {
  height: string;
  birthDate: string;
  weight: string;
  rate: string;
}
export type ProfileFormErrors = Partial<Record<keyof ProfileFormFields, string>>;

function num(s: string): number {
  return s.trim() === '' ? NaN : Number(s);
}

function isValidPastDate(s: string, today: Date): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return false;
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return dt < startOfToday;
}

export function validateProfileForm(f: ProfileFormFields, today: Date): ProfileFormErrors {
  const errors: ProfileFormErrors = {};
  const h = num(f.height);
  if (!(h >= 100 && h <= 250)) errors.height = 'Height must be 100-250 cm';
  if (!isValidPastDate(f.birthDate, today)) errors.birthDate = 'Enter a past date as YYYY-MM-DD';
  else if (ageOn(f.birthDate, today) < 13) errors.birthDate = 'You must be at least 13';
  const w = num(f.weight);
  if (!(w >= 20 && w <= 400)) errors.weight = 'Weight must be 20-400 kg';
  const r = num(f.rate);
  if (!(r >= 0 && r <= 1)) errors.rate = 'Rate must be 0-1 kg/week';
  return errors;
}
