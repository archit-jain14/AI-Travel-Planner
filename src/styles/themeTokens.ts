import type { ThemeMode } from '../App';

/**
 * Centralized Design System Token Mirror for programmatic Canvas/SVG charts
 * (mirrors CSS variables in src/index.css).
 */
export const THEME_TOKENS = {
  light: {
    canvas: '#F4F8F7',
    surface: '#FFFFFF',
    subtle: '#EBF2F1',
    softAccent: '#DCEFEB',
    hero: '#183331',
    textPrimary: '#183331',
    textSecondary: '#64748B',
    textMuted: '#5B6D80',
    accent: '#0D9488',
    accentHover: '#0F766E',
    accentText: '#0D9488',
    onAccent: '#FFFFFF',
    borderSubtle: '#DFEAE8',
    borderDefault: '#CBDCD9',
    chartTrack: '#EBF2F1',
  },
  dark: {
    canvas: '#142321',
    surface: '#203330',
    subtle: '#192B28',
    softAccent: '#294641',
    hero: '#1A2E2B',
    textPrimary: '#E7F3F0',
    textSecondary: '#A7BBB5',
    textMuted: '#8EA59F',
    accent: '#36B8AA',
    accentHover: '#47C9BB',
    accentText: '#36B8AA',
    onAccent: '#0F1F1D',
    borderSubtle: '#2B423E',
    borderDefault: '#37524E',
    chartTrack: '#294641',
  },
} as const;

export const BUDGET_CHART_PALETTE: Record<
  ThemeMode,
  Record<'transport' | 'accommodation' | 'food' | 'activities' | 'misc', string>
> = {
  light: {
    transport: '#183331',
    accommodation: '#0D9488',
    food: '#D97706',
    activities: '#14B8A6',
    misc: '#64748B',
  },
  dark: {
    transport: '#60A5FA',
    accommodation: '#36B8AA',
    food: '#F59E0B',
    activities: '#5EEAD4',
    misc: '#A7BBB5',
  },
};
