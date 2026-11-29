// "Kopitiam" design tokens: porcelain cups, pandan, kaya, chilli on the side.
import {
  BricolageGrotesque_400Regular,
  BricolageGrotesque_500Medium,
  BricolageGrotesque_600SemiBold,
  BricolageGrotesque_700Bold,
  BricolageGrotesque_800ExtraBold,
} from '@expo-google-fonts/bricolage-grotesque';

export const fontAssets = {
  BricolageGrotesque_400Regular,
  BricolageGrotesque_500Medium,
  BricolageGrotesque_600SemiBold,
  BricolageGrotesque_700Bold,
  BricolageGrotesque_800ExtraBold,
};

export const color = {
  porcelain: '#F7F8F5', // background
  surface: '#FFFFFF', // inputs, sheets
  ink: '#18211D', // text
  muted: '#5F6B65', // secondary text (AA on porcelain)
  marble: '#E4E7E1', // dividers, empty tracks, field fill
  pandan: '#1E6A4A', // primary action, progress, HPB
  pandanSoft: '#DDEBE3', // tinted backgrounds for pandan elements
  kaya: '#F0B429', // time plate, selected chips
  kayaSoft: '#FCEFC7',
  chilli: '#C8372D', // over target, destructive, errors
  onPandan: '#FFFFFF',
} as const;

// Android ignores fontWeight for custom families, so each weight is its own family.
export const font = {
  regular: 'BricolageGrotesque_400Regular',
  medium: 'BricolageGrotesque_500Medium',
  semibold: 'BricolageGrotesque_600SemiBold',
  bold: 'BricolageGrotesque_700Bold',
  heavy: 'BricolageGrotesque_800ExtraBold',
} as const;

export const size = { xs: 13, sm: 15, md: 17, lg: 22, xl: 30, hero: 64 } as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, pill: 999 } as const;

export const text = {
  body: { fontFamily: font.regular, fontSize: size.sm, color: color.ink },
  bodyStrong: { fontFamily: font.semibold, fontSize: size.sm, color: color.ink },
  meta: { fontFamily: font.regular, fontSize: size.xs, color: color.muted },
  title: { fontFamily: font.heavy, fontSize: size.xl, color: color.ink, letterSpacing: -0.5 },
  heading: { fontFamily: font.bold, fontSize: size.lg, color: color.ink },
} as const;
