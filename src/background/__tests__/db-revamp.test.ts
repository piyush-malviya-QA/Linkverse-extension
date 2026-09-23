import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import type { Link } from '../../types/interfaces'

// clock.ts reads chrome.storage at import time.
vi.stubGlobal('chrome', {
  storage: { local: { get: async () => ({}), set: async () => {} } },
})

type Db = typeof import('../db')
type YDoc = typeof import('../ydoc')
let db: Db
let ydoc: YDoc

function makeLink(overrides: Partial<Link> = {}): Link {
  return {
    id: crypto.randomUUID(),
    url: `https://example.com/${crypto.randomUUID()}`,
    title: 'Example',
    description: '',
    domain: 'example.com',
    status: 'ok',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

beforeAll(async () => {
  ydoc = await import('../ydoc')
  db = await import('../db')
  await ydoc.setActiveStore('linkverse-revamp-test')
})

beforeEach(() => {
  const s = ydoc.getActiveStore()
  s.links.clear()
  s.collections.clear()
})

describe('patchLink', () => {
  it('applies UI fields and bumps updatedAt (the sync LWW clock)', async () => {
    const link = await db.saveLink(makeLink(), [])
    const out = await db.patchLink(link.id, { pinned: true, state: 'archived', title: '  New title ' })
    expect(out.pinned).toBe(true)
    expect(out.state).toBe('archived')
    expect(out.title).toBe('New title')
    expect(out.updatedAt! >= link.updatedAt!).toBe(true)
  })

  it('keeps the old title when given a blank one', async () => {
    const link = await db.saveLink(makeLink({ title: 'Keep me' }), [])
    expect((await db.patchLink(link.id, { title: '   ' })).title).toBe('Keep me')
  })

  it('clears collectionId when patched with null', async () => {
    const link = await db.saveLink(makeLink({ collectionId: 'c1' }), [])
    expect((await db.patchLink(link.id, { collectionId: null })).collectionId).toBeUndefined()
  })

  it('refuses to edit a tombstoned link', async () => {
    const link = await db.saveLink(makeLink(), [])
    await db.deleteLink(link.id)
    await expect(db.patchLink(link.id, { pinned: true })).rejects.toThrow()
  })
})

describe('bulk ops + restore', () => {
  it('bulk-patches only live links', async () => {
    const a = await db.saveLink(makeLink(), [])
    const b = await db.saveLink(makeLink(), [])
    await db.deleteLink(b.id)
    const out = await db.bulkPatchLinks([a.id, b.id, 'missing'], { collectionId: 'c9' })
    expect(out.map(l => l.id)).toEqual([a.id])
  })

  it('bulk-deletes then restores (undo) with fresh updatedAt', async () => {
    const a = await db.saveLink(makeLink(), [])
    const b = await db.saveLink(makeLink(), [])
    expect(await db.bulkDeleteLinks([a.id, b.id])).toBe(2)
    expect(await db.listLinks()).toHaveLength(0)
    const deletedAt = ydoc.getActiveStore().links.get(a.id)!.updatedAt!
    const restored = await db.restoreLinks([a.id, b.id])
    expect(restored).toHaveLength(2)
    expect(restored[0].deletedAt).toBeUndefined()
    expect(restored[0].updatedAt! >= deletedAt).toBe(true)
    expect(await db.listLinks()).toHaveLength(2)
  })
})

describe('lookupUrl', () => {
  it('matches a tab URL carrying tracking params against the cleaned saved URL', async () => {
    await db.saveLink(makeLink({ url: 'https://news.site/story' }), [])
    const hit = await db.lookupUrl('https://news.site/story?utm_source=x&utm_medium=y')
    expect(hit?.url).toBe('https://news.site/story')
  })

  it('returns null for unsaved pages', async () => {
    expect(await db.lookupUrl('https://nope.dev/')).toBeNull()
  })
})

describe('collections', () => {
  it('reorders and recolours', async () => {
    const a = await db.createCollection('A')
    const b = await db.createCollection('B')
    const order = await db.reorderCollections([b.id, a.id])
    expect(order.map(c => c.name)).toEqual(['B', 'A'])
    expect((await db.setCollectionColor(a.id, '#10B981')).color).toBe('#10B981')
  })
})

describe('importLinks', () => {
  it('adds new URLs, skips known ones, and never imports tombstones as deleted', async () => {
    const existing = await db.saveLink(makeLink({ url: 'https://have.it/' }), [])
    const added = await db.importLinks([
      makeLink({ id: existing.id, url: 'https://have.it/' }),
      makeLink({ url: 'https://fresh.one/', deletedAt: '2026-02-01T00:00:00.000Z', domain: '' }),
    ])
    expect(added).toBe(1)
    const fresh = (await db.listLinks()).find(l => l.url === 'https://fresh.one/')
    expect(fresh?.domain).toBe('fresh.one')
  })
})
