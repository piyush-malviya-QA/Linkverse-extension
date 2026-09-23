import type { Link } from '../../types/interfaces'

export type View = 'all' | 'unread' | 'pinned' | 'archived' | 'dead'
export type SortKey = 'newest' | 'oldest' | 'title' | 'domain'

export interface Filters {
  view: View
  query: string
  collectionId: string | null // '__none__' = uncategorised
  tags: string[]              // AND-match
  domain: string | null
  sort: SortKey
}

export const UNCATEGORIZED = '__none__'

export const DEFAULT_FILTERS: Filters = {
  view: 'all',
  query: '',
  collectionId: null,
  tags: [],
  domain: null,
  sort: 'newest',
}

export const VIEW_LABELS: Record<View, string> = {
  all: 'All',
  unread: 'Unread',
  pinned: 'Pinned',
  archived: 'Archived',
  dead: 'Broken',
}

export const SORT_LABELS: Record<SortKey, string> = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  title: 'Title A–Z',
  domain: 'Domain',
}

export function isArchived(l: Link): boolean {
  return l.state === 'archived'
}

/** Mobile semantics: `state` is 'unread' (inbox, the default) or 'archived';
 * whether it has been read is tracked separately by `readAt`. */
export function isUnread(l: Link): boolean {
  return !isArchived(l) && !l.readAt
}

export function matchesView(l: Link, view: View): boolean {
  switch (view) {
    case 'all': return !isArchived(l)
    case 'unread': return isUnread(l)
    case 'pinned': return !!l.pinned && !isArchived(l)
    case 'archived': return isArchived(l)
    case 'dead': return l.status === 'dead'
  }
}

export function viewCounts(links: Link[]): Record<View, number> {
  const c: Record<View, number> = { all: 0, unread: 0, pinned: 0, archived: 0, dead: 0 }
  for (const l of links) {
    for (const v of Object.keys(c) as View[]) if (matchesView(l, v)) c[v]++
  }
  return c
}

/**
 * Score a link against a query. Every whitespace-separated term must appear
 * somewhere; title hits outrank tag/domain hits, which outrank url/description.
 * Returns 0 for no match.
 */
export function scoreMatch(l: Link, query: string): number {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return 1
  const title = (l.title ?? '').toLowerCase()
  const tags = (l.tags ?? []).join(' ').toLowerCase()
  const domain = (l.domain ?? '').toLowerCase()
  const rest = `${l.url} ${l.description ?? ''} ${l.platform ?? ''} ${l.author ?? ''}`.toLowerCase()
  let score = 0
  for (const t of terms) {
    const term = t.replace(/^#/, '')
    if (title.startsWith(term)) score += 12
    else if (title.includes(term)) score += 8
    else if (tags.includes(term)) score += 6
    else if (domain.includes(term)) score += 5
    else if (rest.includes(term)) score += 2
    else return 0
  }
  return score
}

const byNewest = (a: Link, b: Link) => Date.parse(b.createdAt) - Date.parse(a.createdAt)

export function applyFilters(links: Link[], f: Filters): Link[] {
  const scored: { l: Link; s: number }[] = []
  for (const l of links) {
    if (!matchesView(l, f.view)) continue
    if (f.collectionId === UNCATEGORIZED ? !!l.collectionId : f.collectionId && l.collectionId !== f.collectionId) continue
    if (f.domain && l.domain !== f.domain) continue
    if (f.tags.length && !f.tags.every(t => (l.tags ?? []).includes(t))) continue
    const s = scoreMatch(l, f.query)
    if (s === 0) continue
    scored.push({ l, s })
  }

  const cmp: Record<SortKey, (a: Link, b: Link) => number> = {
    newest: byNewest,
    oldest: (a, b) => -byNewest(a, b),
    title: (a, b) => (a.title ?? '').localeCompare(b.title ?? '', undefined, { sensitivity: 'base' }),
    domain: (a, b) => (a.domain ?? '').localeCompare(b.domain ?? '') || byNewest(a, b),
  }

  const searching = f.query.trim().length > 0
  scored.sort((x, y) => {
    // Pinned float to the top everywhere except the Pinned view itself.
    if (f.view !== 'pinned' && !!x.l.pinned !== !!y.l.pinned) return x.l.pinned ? -1 : 1
    if (searching && x.s !== y.s) return y.s - x.s
    return cmp[f.sort](x.l, y.l)
  })
  return scored.map(x => x.l)
}

export function activeFilterCount(f: Filters): number {
  return (f.collectionId ? 1 : 0) + f.tags.length + (f.domain ? 1 : 0)
}

/** Tag → usage count, most used first. */
export function tagCounts(links: Link[]): [string, number][] {
  const m = new Map<string, number>()
  for (const l of links) for (const t of l.tags ?? []) m.set(t, (m.get(t) ?? 0) + 1)
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

export function domainCounts(links: Link[]): [string, number][] {
  const m = new Map<string, number>()
  for (const l of links) if (l.domain) m.set(l.domain, (m.get(l.domain) ?? 0) + 1)
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

export function collectionCounts(links: Link[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const l of links) {
    if (isArchived(l)) continue
    const k = l.collectionId ?? UNCATEGORIZED
    m.set(k, (m.get(k) ?? 0) + 1)
  }
  return m
}
