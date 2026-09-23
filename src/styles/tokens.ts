// Theme-aware colour references for places Tailwind classes can't reach
// (inline styles, canvas, chrome.action badges). Values live in globals.css.
const v = (name: string) => `rgb(var(--${name}))`

export const bg = v('bg')
export const surface = v('surface')
export const surface2 = v('surface-2')
export const surface3 = v('surface-3')
export const ink = v('ink')
export const ink2 = v('ink-2')
export const ink3 = v('ink-3')
export const accent = v('accent')
export const accentBright = v('accent-bright')
export const ok = v('ok')
export const danger = v('danger')
export const warn = v('warn')
export const line = 'var(--line)'

/** Brand violet as a literal — for chrome.action badges, which can't read CSS. */
export const BRAND_VIOLET = '#7C3AED'

/** Collection colour swatches (mobile parity). Stored on Collection.color. */
export const COLLECTION_SWATCHES = [
  '#8B5CF6', // violet
  '#3B82F6', // blue
  '#06B6D4', // cyan
  '#10B981', // emerald
  '#F59E0B', // amber
  '#F97316', // orange
  '#EF4444', // red
  '#EC4899', // pink
] as const
