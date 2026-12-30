export const themes = ['blue', 'jade', 'sand', 'night', 'jackpot'] as const
export type Theme = (typeof themes)[number]
export type LightTheme = Exclude<Theme, 'night' | 'jackpot'>
export type Appearance = { mode: Theme | 'system'; day: LightTheme }
export const themeNames = { blue: '晴空蓝', jade: '松石绿', sand: '暖沙金', night: '深夜蓝', jackpot: '爆金币' }
export const themeKey = 'pocket:appearance:1'
export const fallback: Appearance = { mode: 'blue', day: 'blue' }

function isDay(mode: unknown): mode is LightTheme {
  return mode === 'blue' || mode === 'jade' || mode === 'sand'
}

export function parseAppearance(raw: string | null): Appearance {
  try {
    const p = JSON.parse(raw || 'null')
    if (!p || !(p.mode === 'system' || themes.includes(p.mode))) return fallback
    if (isDay(p.mode)) return { mode: p.mode, day: p.mode }
    return { mode: p.mode, day: isDay(p.day) ? p.day : fallback.day }
  } catch {
    return fallback
  }
}
export function resolveTheme(p: Appearance, dark: boolean): Theme {
  return p.mode === 'system' ? (dark ? 'night' : p.day) : p.mode
}
export function chooseTheme(p: Appearance, mode: Appearance['mode']): Appearance {
  return { mode, day: isDay(mode) ? mode : p.day }
}
