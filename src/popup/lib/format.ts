/** "just now", "5m", "3h", "2d", "Mar 4", "Mar 4, 2024". Short form for dense rows. */
export function relativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return ''
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return ''
  const mins = Math.round((now - then) / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.round(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.round(hrs / 24)
  if (days < 7) return `${days}d ago`
  const d = new Date(then)
  const sameYear = d.getFullYear() === new Date(now).getFullYear()
  return d.toLocaleDateString(undefined, sameYear
    ? { month: 'short', day: 'numeric' }
    : { month: 'short', day: 'numeric', year: 'numeric' })
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`
}

/** Normalise free text into a tag: lower-case, spaces → dashes. */
export function toTag(raw: string): string {
  return raw.trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-')
}

export function initials(nameOrEmail: string): string {
  const base = nameOrEmail.split('@')[0]
  const parts = base.split(/[\s._-]+/).filter(Boolean)
  const s = parts.length >= 2 ? parts[0][0] + parts[1][0] : base.slice(0, 2)
  return s.toUpperCase()
}

// Mirrors Linkverse/utils/resurfaceEngine.ts (SR_INTERVALS, REMINDER_MAP,
// prepareResurfaceOnSave) so a reminder set here resurfaces identically on mobile.
const SR_INTERVALS = [1, 3, 7, 14, 30, 60, 90]
const REMINDER_MAP = { tomorrow: 0, '1week': 2, '1month': 4 } as const
export type ReminderChoice = keyof typeof REMINDER_MAP

export function reminderPatch(choice: ReminderChoice | null, from = new Date()) {
  if (!choice) return { resurfaceEnabled: false, skipResurface: false }
  const idx = REMINDER_MAP[choice]
  const next = new Date(from)
  next.setDate(next.getDate() + SR_INTERVALS[idx])
  next.setHours(9, 0, 0, 0)
  return {
    resurfaceEnabled: true,
    resurfaceIntervalIdx: idx,
    reminderChoice: choice,
    nextResurfaceAt: next.toISOString(),
    skipResurface: false,
  }
}
