import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import type { Link } from '../../types/interfaces'
import type { LinkPreviewResult } from '../linkPreview'
import { getImageExpiry } from '../../utils/imageExpiry'

// clock.ts reads chrome.storage at import time.
vi.stubGlobal('chrome', {
  storage: { local: { get: async () => ({}), set: async () => {} } },
})

type Db = typeof import('../db')
type YDoc = typeof import('../ydoc')
type Refresh = typeof import('../refreshImage')
let db: Db
let ydoc: YDoc
let refresh: Refresh

const DAY = 86_400_000
const hexExpiry = (ms: number) => Math.floor(ms / 1000).toString(16)
const EXPIRED = `https://scontent.xx.fbcdn.net/v/old.jpg?oe=${hexExpiry(Date.now() - DAY)}`
const FRESH = `https://scontent.xx.fbcdn.net/v/new.jpg?oe=${hexExpiry(Date.now() + 20 * DAY)}`

function meta(images: string[], httpStatus = 200): LinkPreviewResult {
  return { title: 'Post', description: '', images, favicons: [], resolvedUrl: 'https://www.instagram.com/p/x/', httpStatus }
}

function makeLink(overrides: Partial<Link> = {}): Link {
  return {
    id: crypto.randomUUID(),
    url: `https://www.instagram.com/p/${crypto.randomUUID()}/`,
    title: 'Post',
    description: '',
    domain: 'instagram.com',
    status: 'ok',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const granted = { hasHostAccess: async () => true, fetchOEmbedFn: async () => null }

beforeAll(async () => {
  ydoc = await import('../ydoc')
  db = await import('../db')
  refresh = await import('../refreshImage')
  await ydoc.setActiveStore('linkverse-refresh-image-test')
})

beforeEach(() => {
  ydoc.getActiveStore().links.clear()
  refresh._resetRefreshState()
})

describe('refreshLinkImage', () => {
  it('replaces an expired image with the fresh og:image, storing its own expiry, and bumps updatedAt', async () => {
    const link = await db.saveLink(makeLink({ image: EXPIRED }), [])
    const image = await refresh.refreshLinkImage(link, { ...granted, fetchMetadata: async () => meta([FRESH]) })
    expect(image).toBe(FRESH)
    const stored = (await db.listLinks()).find((l) => l.id === link.id)!
    expect(stored.image).toBe(FRESH)
    expect(stored.imageExpiresAt).toBe(new Date(getImageExpiry(FRESH)!).toISOString())
    expect(stored.updatedAt! > link.updatedAt!).toBe(true)
  })

  it('clears imageExpiresAt when the refreshed image is a plain, unsigned URL', async () => {
    const link = await db.saveLink(makeLink({ image: EXPIRED, imageExpiresAt: new Date(Date.now() - DAY).toISOString() }), [])
    const image = await refresh.refreshLinkImage(link, {
      ...granted, fetchMetadata: async () => meta(['https://example.com/plain.jpg']),
    })
    expect(image).toBe('https://example.com/plain.jpg')
    const stored = (await db.listLinks()).find((l) => l.id === link.id)!
    expect(stored.imageExpiresAt).toBeUndefined()
  })

  it('keeps the stored image when the page is a login wall / error', async () => {
    const link = await db.saveLink(makeLink({ image: EXPIRED }), [])
    const image = await refresh.refreshLinkImage(link, { ...granted, fetchMetadata: async () => meta([FRESH], 403) })
    expect(image).toBeNull()
    expect((await db.listLinks()).find((l) => l.id === link.id)!.image).toBe(EXPIRED)
  })

  it('does not fetch without the optional <all_urls> grant', async () => {
    const link = await db.saveLink(makeLink({ image: EXPIRED }), [])
    const fetchMetadata = vi.fn(async () => meta([FRESH]))
    const image = await refresh.refreshLinkImage(link, { hasHostAccess: async () => false, fetchMetadata })
    expect(image).toBeNull()
    expect(fetchMetadata).not.toHaveBeenCalled()
  })

  it('honours the per-link cooldown and dedupes concurrent calls', async () => {
    const link = await db.saveLink(makeLink({ image: EXPIRED }), [])
    const fetchMetadata = vi.fn(async () => meta([]))
    const deps = { ...granted, fetchMetadata }
    await Promise.all([refresh.refreshLinkImage(link, deps), refresh.refreshLinkImage(link, deps)])
    await refresh.refreshLinkImage(link, deps)
    expect(fetchMetadata).toHaveBeenCalledTimes(1)
  })
})

describe('refreshExpiringImages', () => {
  it('refreshes only links whose signed image is expired or expiring', async () => {
    const expiring = await db.saveLink(makeLink({ image: EXPIRED }), [])
    const healthy = await db.saveLink(makeLink({ image: FRESH }), [])
    const plain = await db.saveLink(makeLink({ image: 'https://example.com/a.jpg' }), [])
    const fetchMetadata = vi.fn(async () => meta([FRESH]))

    const n = await refresh.refreshExpiringImages(20, { ...granted, fetchMetadata })

    expect(n).toBe(1)
    expect(fetchMetadata).toHaveBeenCalledTimes(1)
    expect(fetchMetadata).toHaveBeenCalledWith(expiring.url)
    const byId = new Map((await db.listLinks()).map((l) => [l.id, l]))
    expect(byId.get(expiring.id)!.image).toBe(FRESH)
    expect(byId.get(healthy.id)!.image).toBe(FRESH)
    expect(byId.get(plain.id)!.image).toBe('https://example.com/a.jpg')
  })

  it('prefers the stored imageExpiresAt column over re-parsing the URL', async () => {
    // FRESH's own oe says it's good for 20 more days, but a stale stored
    // column (e.g. left over from before this link was last touched) says
    // it already expired — the column must win, not a re-parse of the URL.
    const staleColumn = await db.saveLink(
      makeLink({ image: FRESH, imageExpiresAt: new Date(Date.now() - DAY).toISOString() }), [],
    )
    const fetchMetadata = vi.fn(async () => meta([FRESH]))

    const n = await refresh.refreshExpiringImages(20, { ...granted, fetchMetadata })

    expect(n).toBe(0) // image unchanged (fetchMetadata still returns FRESH), but it WAS picked as a candidate
    expect(fetchMetadata).toHaveBeenCalledWith(staleColumn.url)
  })
})
