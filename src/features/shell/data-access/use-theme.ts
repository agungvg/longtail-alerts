import * as SystemUI from 'expo-system-ui'
import { useEffect } from 'react'
import { Uniwind, useUniwind } from 'uniwind'

export type Theme = 'dark' | 'light' | 'system'
export type ThemeOption = { label: string; name: Theme }

// LongTail accent system (DESIGN-REVIEW.md §4 item 1) — one lime accent, not
// the Expo template's three blues. Lime #8DC63F on white fails (2.04:1), so it
// only ever appears as a FILL with dark text, or as text on a dark background.
// - ACCENT_FILL: lime fill for primary buttons/chips, both modes (7.16:1 with ACCENT_ON_FILL)
// - ACCENT_ON_FILL: lime-950 #1A2E05, text on the lime fill
// - ACCENT_TEXT_LIGHT: lime-700 #4D7C0F, accent text/icons in light mode (4.99:1 on white)
// - ACCENT_TEXT_DARK: lime #8DC63F, accent text/icons in dark mode (10.28:1 on black)
const ACCENT_FILL = '#8DC63F'
const ACCENT_ON_FILL = '#1A2E05'
const ACCENT_TEXT_LIGHT = '#4D7C0F'
const ACCENT_TEXT_DARK = '#8DC63F'
const BG_DARK = '#000000'
const BG_LIGHT = '#FFFFFF'
const FG_DARK = '#FAFAFA'
const FG_LIGHT = '#111827'
const MUTED_DARK = '#A3A3A3'
const MUTED_LIGHT = '#6B7280'

const themes: ThemeOption[] = [
  { label: 'Dark', name: 'dark' },
  { label: 'Light', name: 'light' },
  { label: 'System', name: 'system' },
]

export interface UseThemeResult {
  accentFill: string
  accentOnFill: string
  accentText: string
  activeTheme: Theme
  backgroundColor: string
  foregroundColor: string
  iconColor: { default: string; selected: string }
  indicatorColor: string
  isDark: boolean
  isLight: boolean
  mutedColor: string
  navigationHeaderOptions: {
    headerShadowVisible: false
    headerStyle: { backgroundColor: string }
    headerTitleAlign: 'left'
    headerTintColor: string
    headerTitleStyle: { color: string }
  }
  theme: 'dark' | 'light'
  themes: ThemeOption[]
  tintColor: string
}

export function setTheme(theme: Theme) {
  Uniwind.setTheme(theme)
}

export function useTheme(): UseThemeResult {
  const { hasAdaptiveThemes, theme } = useUniwind()
  const isDark = theme === 'dark'
  const isLight = theme === 'light'
  const backgroundColor = isLight ? BG_LIGHT : BG_DARK
  const foregroundColor = isLight ? FG_LIGHT : FG_DARK
  const mutedColor = isLight ? MUTED_LIGHT : MUTED_DARK
  // The accent text color is the single tint used for tab labels, selected
  // icons and header tint (light: lime-700 4.99:1 on white; dark: lime 10.28:1).
  const accentText = isLight ? ACCENT_TEXT_LIGHT : ACCENT_TEXT_DARK

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(backgroundColor).catch(() => undefined)
  }, [backgroundColor])

  return {
    accentFill: ACCENT_FILL,
    accentOnFill: ACCENT_ON_FILL,
    accentText,
    activeTheme: hasAdaptiveThemes ? 'system' : theme,
    backgroundColor,
    foregroundColor,
    iconColor: { default: mutedColor, selected: accentText },
    indicatorColor: isLight ? '#E6F4FE' : '#102A43',
    isDark,
    isLight,
    mutedColor,
    navigationHeaderOptions: {
      headerShadowVisible: false,
      headerStyle: { backgroundColor },
      headerTitleAlign: 'left',
      headerTintColor: accentText,
      headerTitleStyle: { color: foregroundColor },
    },
    theme,
    themes,
    tintColor: accentText,
  }
}
