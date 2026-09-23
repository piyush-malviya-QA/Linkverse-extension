import { describe, it, expect } from 'vitest'
import type { Link } from '../../types/interfaces'
import { applyFilters, DEFAULT_FILTERS, isUnread, scoreMatch, viewCounts, UNCATEGORIZED } from '../state/filters'
import { reminderPatch, relativeTime, toTag } from '../lib/format'

let n = 0
const L = (o: Partial<Link> = {}): Link => ({
  id: `l${++n}`,
  url: `https://site${n}.com/`,
  title: `Link ${n}`,
  description: '',
  domain: `site${n}.com`,
  status: 'ok',
  createdAt: new Date(Date.UTC(2026, 0, n)).toISOString(),
  ...o,
})

describe('views', () => {
  it('follows mobile semantics: unread = inbox and never read', () => {
    expect(isUnread(L({ state: 'unread' }))).toBe(true)
    expect(isUnread(L({}))).toBe(true)
    expect(isUnread(L({ readAt: '2026-01-01T00:00:00Z' }))).toBe(false)
    expect(isUnread(L({ state: 'archived' }))).toBe(false)
  })

  it('counts each view; archived links leave All', () => {
    const c = viewCounts([L(), L({ pinned: true }), L({ state: 'archived', pinned: true }), L({ status: 'dead', readAt: 'x' })])
    expect(c).toEqual({ all: 3, unread: 2, pinned: 1, archived: 1, dead: 1 })
  })
})

describe('applyFilters', () => {
  const a = L({ title: 'React hooks guide', tags: ['react', 'guide'], collectionId: 'c1' })
  const b = L({ title: 'CSS grid', tags: ['css'], pinned: true })
  const c = L({ title: 'Rust book', domain: 'rust-lang.org', tags: ['rust', 'guide'] })
  const all = [a, b, c]

  it('floats pinned links to the top, then newest first', () => {
    expect(applyFilters(all, DEFAULT_FILTERS).map(l => l.id)).toEqual([b.id, c.id, a.id])
  })

  it('AND-matches tags and filters by collection / unsorted', () => {
    expect(applyFilters(all, { ...DEFAULT_FILTERS, tags: ['guide'] }).map(l => l.id)).toEqual([c.id, a.id])
    expect(applyFilters(all, { ...DEFAULT_FILTERS, tags: ['guide', 'react'] })).toEqual([a])
    expect(applyFilters(all, { ...DEFAULT_FILTERS, collectionId: 'c1' })).toEqual([a])
    expect(applyFilters(all, { ...DEFAULT_FILTERS, collectionId: UNCATEGORIZED }).map(l => l.id)).toEqual([b.id, c.id])
  })

  it('ranks search hits by field and requires every term', () => {
    expect(scoreMatch(a, 'nothing-here')).toBe(0)
    expect(scoreMatch(a, 'react guide')).toBeGreaterThan(0)
    expect(scoreMatch(c, '#rust')).toBeGreaterThan(0)
    const r = applyFilters(all, { ...DEFAULT_FILTERS, query: 'guide' })
    expect(r[0].id).toBe(a.id) // title hit beats tag-only hit on c
  })

  it('sorts by title', () => {
    expect(applyFilters([a, c], { ...DEFAULT_FILTERS, sort: 'title' }).map(l => l.title)).toEqual(['React hooks guide', 'Rust book'])
  })
})

describe('format helpers', () => {
  it('builds tags', () => expect(toTag('  #Machine Learning ')).toBe('machine-learning'))

  it('relative time', () => {
    const now = Date.parse('2026-03-10T12:00:00Z')
    expect(relativeTime('2026-03-10T11:58:00Z', now)).toBe('2m ago')
    expect(relativeTime('2026-03-08T12:00:00Z', now)).toBe('2d ago')
  })

  it('reminders mirror the mobile spaced-repetition map', () => {
    const from = new Date('2026-03-10T15:00:00')
    const week = reminderPatch('1week', from)
    expect(week).toMatchObject({ resurfaceEnabled: true, resurfaceIntervalIdx: 2, reminderChoice: '1week' })
    expect(new Date(week.nextResurfaceAt!).getDate()).toBe(17)
    expect(reminderPatch('1month', from).resurfaceIntervalIdx).toBe(4)
    expect(reminderPatch(null)).toEqual({ resurfaceEnabled: false, skipResurface: false })
  })
})
