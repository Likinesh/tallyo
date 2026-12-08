/**
 * Tallyo design tokens as plain values.
 * Use in places that cannot read CSS variables: the web PWA's inline styles
 * (apps/server/src/app/page.tsx) and React Native (apps/mobile).
 * Keep these in sync with apps/desktop/src/renderer/theme.css.
 */

export const mocha = {
  bgBase: '#1a120e',
  bgSurface: '#241812',
  bgRaised: '#2e2018',
  bgHover: '#3a2a20',
  border: '#4a362a',
  borderSubtle: '#362619',

  text: '#f4eadb',
  text2: '#c9b79c',
  textMuted: '#9c8872',

  gold300: '#f0ddb0',
  gold400: '#e4c98a',
  gold500: '#d4af6a',
  gold600: '#b8913f',

  amber400: '#e0833f',
  amber500: '#c8662a',
  amber600: '#a8501f',

  accent: '#d4af6a',
  accentContrast: '#1a120e',
  accentText: '#e4c98a',
  warn: '#c8662a',
  warnText: '#e0833f',
  positive: '#9bb07a',
  danger: '#d0584b',
} as const;

export const latte = {
  bgBase: '#fbf6ee',
  bgSurface: '#ffffff',
  bgRaised: '#f4ebdd',
  bgHover: '#ecdfcb',
  border: '#dccbb0',
  borderSubtle: '#eadfcb',

  text: '#2b1d16',
  text2: '#5c4636',
  textMuted: '#7d6652',

  gold300: '#e6cf94',
  gold400: '#c9a24f',
  gold500: '#b8913f',
  gold600: '#8f6b1f',

  amber400: '#c8662a',
  amber500: '#a8501f',
  amber600: '#8a3f17',

  accent: '#8f6b1f',
  accentContrast: '#ffffff',
  accentText: '#7d5b14',
  warn: '#a8501f',
  warnText: '#94461a',
  positive: '#4f6b34',
  danger: '#b3382c',
} as const;

/** Eight chart colors. Pair with labels or patterns; never rely on color alone. */
export const chartMocha = [
  '#d4af6a',
  '#c8662a',
  '#a04a3a',
  '#b98a5b',
  '#8a9a6b',
  '#5f8a87',
  '#8e6e7c',
  '#cbb89a',
] as const;

export const chartLatte = [
  '#b8913f',
  '#a8501f',
  '#8a3b2c',
  '#9a6c3e',
  '#6b7d4c',
  '#3f6e6b',
  '#755665',
  '#a89478',
] as const;

export const spacing = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40 } as const;
export const radius = { control: 8, card: 12, pill: 999 } as const;

export type Palette = typeof mocha | typeof latte;
export type ThemeName = 'mocha' | 'latte';

/** Return the Mocha or Latte palette by theme name. */
export function getPalette(theme: ThemeName): Palette {
  return theme === 'latte' ? latte : mocha;
}

/** Return the 8-color chart palette for Mocha or Latte. */
export function getChartColors(theme: ThemeName): readonly string[] {
  return theme === 'latte' ? chartLatte : chartMocha;
}

/** Budget progress color level: gold under 80%, amber 80-100%, red above 100%. */
export function budgetLevel(spentMinor: number, limitMinor: number): 'ok' | 'warn' | 'over' {
  if (limitMinor <= 0) return 'ok';
  const ratio = spentMinor / limitMinor;
  if (ratio > 1) return 'over';
  if (ratio >= 0.8) return 'warn';
  return 'ok';
}

/** Shared Latte (light) / Mocha (dark) palette and spacing tokens for Desktop, PWA, and Mobile. */
export const TALLYO_TOKENS = {
  light: {
    bg: latte.bgBase,
    surface: latte.bgSurface,
    surfaceMuted: latte.bgRaised,
    text: latte.text,
    textMuted: latte.textMuted,
    border: latte.border,
    primary: latte.accent,
    primaryText: latte.accentContrast,
    income: latte.positive,
    expense: latte.danger,
    warning: latte.warnText,
  },
  dark: {
    bg: mocha.bgBase,
    surface: mocha.bgSurface,
    surfaceMuted: mocha.bgRaised,
    text: mocha.text,
    textMuted: mocha.textMuted,
    border: mocha.border,
    primary: mocha.accent,
    primaryText: mocha.accentContrast,
    income: mocha.positive,
    expense: mocha.danger,
    warning: mocha.warnText,
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
  },
  radius: {
    sm: 6,
    md: 10,
    lg: 16,
    full: 9999,
  },
} as const;
