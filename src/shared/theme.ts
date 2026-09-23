// Theme preference: 'system' follows the OS, otherwise forced. Stored in
// localStorage (all extension pages share one origin, and it's synchronous so
// public/theme-boot.js can apply it before first paint).

export type ThemePref = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

const KEY = 'lv_theme'
const LEGACY_KEY = 'lv-ext-theme'
const media = () => window.matchMedia('(prefers-color-scheme: dark)')

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY)
    if (v === 'light' || v === 'dark' || v === 'system') return v
  } catch {
    // storage blocked — fall through to system
  }
  return 'system'
}

export function resolveTheme(pref: ThemePref): ResolvedTheme {
  if (pref === 'system') return media().matches ? 'dark' : 'light'
  return pref
}

export function applyTheme(pref: ThemePref): ResolvedTheme {
  const resolved = resolveTheme(pref)
  document.documentElement.setAttribute('data-theme', resolved)
  return resolved
}

export function setThemePref(pref: ThemePref): ResolvedTheme {
  try {
    localStorage.setItem(KEY, pref)
    localStorage.removeItem(LEGACY_KEY)
  } catch {
    // non-persistent this session; still apply
  }
  return applyTheme(pref)
}

/** Re-applies on OS appearance change (when on 'system') and on changes made
 * from another extension page (popup ↔ full-page library). */
export function watchTheme(onChange: (pref: ThemePref, resolved: ResolvedTheme) => void): () => void {
  const onMedia = () => {
    const pref = getThemePref()
    if (pref === 'system') onChange(pref, applyTheme(pref))
  }
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return
    const pref = getThemePref()
    onChange(pref, applyTheme(pref))
  }
  const mq = media()
  mq.addEventListener('change', onMedia)
  window.addEventListener('storage', onStorage)
  return () => {
    mq.removeEventListener('change', onMedia)
    window.removeEventListener('storage', onStorage)
  }
}
