import { describe, it, expect, beforeEach, vi } from 'vitest'
import vectors from './sync-vectors.json'

// ── chrome.storage.local fake ────────────────────────────────────────────────
const storage = new Map<string, unknown>()
;(globalThis as unknown as { chrome: unknown }).chrome = {
  storage: {
    local: {
      get: async (k: string | string[]) => {
        const keys = Array.isArray(k) ? k : [k]
        return Object.fromEntries(keys.filter((x) => storage.has(x)).map((x) => [x, storage.get(x)]))
      },
      set: async (o: Record<string, unknown>) => { for (const [k, v] of Object.entries(o)) storage.set(k, v) },
      remove: async (k: string | string[]) => { for (const x of Array.isArray(k) ? k : [k]) storage.delete(x) },
    },
  },
}

// ── fake server behind the RPC transport (mirrors the sync_push/sync_pull SQL) ─
interface Row { id: string; data: Record<string, unknown>; updated_at: string; deleted_at: string | null; edited_at: string }
const server = {
  links: new Map<string, Row>(),
  collections: new Map<string, Row>(),
  pushCalls: 0,
  onPush: null as null | ((call: number) => void),
  // Mirrors 20260924120000_pro_gated_sync.sql: sync RPCs and writes need
  // Pro + consent; reading and deleting your own rows is always allowed.
  access: { entitled: true, consented: true },
  /** Every call the engine made, in order. */
  log: [] as string[],
}
const canSync = () => server.access.entitled && server.access.consented
const denied = (name: string) => new Error(`${name} failed: 403 {"code":"42501","message":"sync_not_allowed"}`)
const accessRow = () => ({
  entitled: server.access.entitled,
  consented: server.access.entitled && server.access.consented,
  has_cloud_data: server.links.size + server.collections.size > 0,
})
let tick = 0
const stamp = () => new Date(Date.UTC(2026, 8, 23) + ++tick).toISOString()

vi.mock('../restClient', () => ({
  setDeviceIdHeader: () => {},
  reportDeviceSynced: async () => {
    server.log.push('heartbeat')
    if (!canSync()) throw denied('device_sync_state')
  },
  fetchSubscriptionStatus: async () => null,
  fetchSyncAccess: async () => { server.log.push('get_sync_access'); return accessRow() },
  acceptSyncConsent: async () => {
    server.log.push('accept_sync_consent')
    if (!server.access.entitled) throw denied('accept_sync_consent')
    server.access.consented = true
    return accessRow()
  },
  deleteMyCloudData: async () => {
    server.log.push('delete_my_cloud_data')
    const out = { links: server.links.size, collections: server.collections.size }
    server.links.clear()
    server.collections.clear()
    server.access.consented = false
    return out
  },
  selectOwnRows: async (t: 'links' | 'collections', offset: number, limit: number) => {
    server.log.push(`select:${t}`)
    return [...server[t].values()]
      .sort((a, b) => (a.updated_at === b.updated_at ? (a.id < b.id ? -1 : 1) : a.updated_at < b.updated_at ? -1 : 1))
      .slice(offset, offset + limit)
      .map((r) => structuredClone(r))
  },
  isSyncNotAllowedError: (e: unknown) => /42501/.test((e as Error)?.message ?? ''),
  syncPull: async (cursor: Record<'links' | 'collections', { ts: string; id: string }>, limit: number) => {
    server.log.push('sync_pull')
    if (!canSync()) throw denied('sync_pull')
    const page = (t: 'links' | 'collections') =>
      [...server[t].values()]
        .filter((r) => r.updated_at > cursor[t].ts || (r.updated_at === cursor[t].ts && r.id > cursor[t].id))
        .sort((a, b) => (a.updated_at === b.updated_at ? (a.id < b.id ? -1 : 1) : a.updated_at < b.updated_at ? -1 : 1))
        .slice(0, limit)
        .map((r) => structuredClone(r))
    return { links: page('links'), collections: page('collections'), limit, server_now: new Date().toISOString() }
  },
  syncPush: async (table: 'links' | 'collections', rows: Array<{ id: string; data: Record<string, unknown>; deleted_at: string | null; edited_at: string }>) => {
    server.log.push('sync_push')
    if (!canSync()) throw denied('sync_push')
    server.onPush?.(++server.pushCalls)
    return rows.map((r) => {
      const cur = server[table].get(r.id)
      if (!cur || Date.parse(r.edited_at) > Date.parse(cur.edited_at)) {
        server[table].set(r.id, { id: r.id, data: structuredClone(r.data), updated_at: stamp(), deleted_at: r.deleted_at, edited_at: r.edited_at })
      }
      return structuredClone(server[table].get(r.id)!)
    })
  },
}))

const contract = await import('../contract')
const outbox = await import('../outbox')
const { setActiveStore, getActiveStore } = await import('../../ydoc')
const engine = await import('../syncEngine')
const db = await import('../../db')
const active = await import('../../activeStore')

const link = (id: string, extra: Record<string, unknown> = {}) =>
  ({ id, url: `https://${id}.test`, title: id, description: '', domain: `${id}.test`, status: 'ok' as const, createdAt: '2026-01-01T00:00:00.000Z', ...extra })

describe('sync contract (shared vectors)', () => {
  it.each(vectors.canonicalKey)('canonicalKey($in)', (v) => {
    expect(contract.canonicalKey(v.in)).toBe(v.out)
  })
  it.each(vectors.dedupe)('planDedupe: $name', (v) => {
    const groups = contract.planDedupe(v.links as unknown as import("../contract").DedupLink[])
    if (v.survivor === null) return expect(groups).toHaveLength(0)
    expect(groups[0].survivor.id).toBe(v.survivor)
    expect(groups[0].losers.map((l) => l.id)).toEqual(v.losers)
    expect(groups[0].changes).toEqual(v.changes)
  })
  it.each(vectors.remoteWins.map((v, i) => ({ ...v, i })))('remoteWins #$i', (v) => {
    expect(contract.remoteWins(v.remote as never, v.local as never)).toBe(v.wins)
  })
  it.each(vectors.backoff)('backoff($failures)', (v) => {
    expect(contract.backoffMs(v.failures, () => v.rand)).toBe(v.ms)
  })
})

describe('outbox', () => {
  beforeEach(() => storage.clear())

  it('keeps an entry re-enqueued after the snapshot', async () => {
    await outbox.enqueue('u', 'link', ['a', 'b'])
    const snap = await outbox.getOutbox('u')
    await outbox.enqueue('u', 'link', ['a'])
    await outbox.removeFromOutbox('u', 'link', snap.link)
    expect((await outbox.getOutbox('u')).link.map((e) => e.id)).toEqual(['a'])
  })

  it('reads the legacy array format', async () => {
    storage.set('lv-outbox-u', { link: ['x'], collection: ['c'] })
    const o = await outbox.getOutbox('u')
    expect(o.link.map((e) => e.id)).toEqual(['x'])
    expect(o.collection.map((e) => e.id)).toEqual(['c'])
  })
})

describe('sync engine', () => {
  let n = 0
  async function freshUser() {
    storage.clear()
    server.links.clear()
    server.collections.clear()
    server.pushCalls = 0
    server.onPush = null
    server.access = { entitled: true, consented: true }
    server.log = []
    const userId = `user-${++n}`
    const store = await setActiveStore(`test-${userId}`)
    outbox.attachOutboxObserver(store, userId)
    return { userId, store }
  }

  it('pulls every row when more than a page shares one updated_at', async () => {
    const { userId, store } = await freshUser()
    const ts = '2026-09-23T00:00:00.000001+00:00'
    for (let i = 0; i < 250; i++) {
      const id = `t${String(i).padStart(3, '0')}`
      server.links.set(id, { id, data: link(id), updated_at: ts, deleted_at: null, edited_at: ts })
    }
    server.collections.set('mine', { id: 'mine', data: { id: 'mine', name: 'Mine', createdAt: ts }, updated_at: ts, deleted_at: null, edited_at: ts })
    const r = await engine.runSync(userId)
    expect(r.ok).toBe(true)
    expect(store.links.size).toBe(250)
  })

  it('seeds starter collections only into an empty account', async () => {
    const { userId, store } = await freshUser()
    await engine.runSync(userId)
    expect([...store.collections.keys()].sort()).toEqual(contract.DEFAULT_COLLECTIONS.map((c) => c.id).sort())
    expect(server.collections.size).toBe(4)
    expect([...server.collections.values()].every((c) => c.edited_at === contract.EPOCH)).toBe(true)
  })

  it('keeps an edit made while its earlier version is being pushed', async () => {
    const { userId, store } = await freshUser()
    server.collections.set('mine', { id: 'mine', data: { id: 'mine', name: 'Mine', createdAt: '2026-01-01T00:00:00.000Z' }, updated_at: stamp(), deleted_at: null, edited_at: '2026-01-01T00:00:00.000Z' })
    store.links.set('m1', { ...link('m1'), title: 'v1', updatedAt: '2026-09-20T00:00:00.000Z' })
    server.onPush = (call) => {
      if (call === 1) store.links.set('m1', { ...link('m1'), title: 'v2', updatedAt: '2026-09-20T00:05:00.000Z' })
    }
    await engine.runSync(userId)
    expect(store.links.get('m1')?.title).toBe('v2')
    server.onPush = null
    await engine.runSync(userId)
    expect(server.links.get('m1')?.data.title).toBe('v2')
  })

  it('an older edit uploaded later loses to a newer server edit', async () => {
    const { userId, store } = await freshUser()
    server.collections.set('mine', { id: 'mine', data: { id: 'mine', name: 'Mine', createdAt: '2026-01-01T00:00:00.000Z' }, updated_at: stamp(), deleted_at: null, edited_at: '2026-01-01T00:00:00.000Z' })
    const newer = '2026-09-20T10:00:00.000Z'
    server.links.set('w1', { id: 'w1', data: { ...link('w1'), title: 'phone' }, updated_at: stamp(), deleted_at: null, edited_at: newer })
    store.links.set('w1', { ...link('w1'), title: 'extension', updatedAt: '2026-09-20T05:00:00.000Z' })
    await engine.runSync(userId)
    expect(server.links.get('w1')?.data.title).toBe('phone')
    expect(store.links.get('w1')?.title).toBe('phone')
  })

  it('queues a call made during a cycle instead of dropping it', async () => {
    const { userId } = await freshUser()
    const first = engine.runSync(userId)
    const second = await engine.runSync(userId)
    expect(second).toEqual({ ok: true, reason: 'queued' })
    await first
  })

  it('Free: makes no sync requests and uploads nothing', async () => {
    const { userId, store } = await freshUser()
    server.access = { entitled: false, consented: false }
    store.links.set('f1', { ...link('f1'), updatedAt: '2026-09-24T00:00:00.000Z' })
    const r = await engine.runSync(userId)
    expect(r).toEqual({ ok: false, reason: 'sync-off' })
    expect(server.log).toEqual(['get_sync_access'])
    await engine.runSync(userId)
    expect(server.log).toEqual(['get_sync_access']) // cached "no" is reused
    expect(server.links.size).toBe(0)
    expect(store.links.has('f1')).toBe(true)
  })

  it('Pro without consent: no pull, push or heartbeat', async () => {
    const { userId } = await freshUser()
    server.access = { entitled: true, consented: false }
    expect(await engine.runSync(userId)).toEqual({ ok: false, reason: 'sync-off' })
    expect(server.log.filter((l) => l !== 'get_sync_access')).toEqual([])
  })

  it('consent uploads the library saved before upgrading', async () => {
    const { userId, store } = await freshUser()
    server.access = { entitled: true, consented: false }
    store.links.set('p1', { ...link('p1'), updatedAt: '2026-09-24T00:00:00.000Z' })
    await engine.runSync(userId)
    expect(server.links.size).toBe(0)
    const r = await engine.enableSync(userId)
    expect(r.ok).toBe(true)
    expect(server.links.has('p1')).toBe(true)
  })

  it('re-enabling after the server copy was deleted re-uploads everything', async () => {
    const { userId, store } = await freshUser()
    store.links.set('a1', { ...link('a1'), updatedAt: '2026-09-24T00:00:00.000Z' })
    await engine.runSync(userId)
    expect(server.links.has('a1')).toBe(true)
    await engine.downloadAndDeleteCloudCopy(userId)
    expect(server.links.size).toBe(0)
    expect(await engine.runSync(userId)).toEqual({ ok: false, reason: 'sync-off' })
    await engine.enableSync(userId)
    expect(server.links.has('a1')).toBe(true)
  })

  it('a lapse caught by the server turns sync off', async () => {
    const { userId, store } = await freshUser()
    await engine.runSync(userId)
    server.access = { entitled: false, consented: false }
    store.links.set('x1', { ...link('x1'), updatedAt: '2026-09-24T00:00:00.000Z' })
    expect(await engine.runSync(userId)).toEqual({ ok: false, reason: 'sync-off' })
    expect(server.links.has('x1')).toBe(false)
    const before = server.log.length
    await engine.runSync(userId)
    expect(server.log.slice(before)).toEqual([]) // refreshed "no" is cached
  })

  it('leaving Pro: downloads the server copy, then deletes it', async () => {
    const { userId, store } = await freshUser()
    server.access = { entitled: false, consented: false }
    server.links.set('s1', { id: 's1', data: link('s1', { title: 'only on server' }), updated_at: stamp(), deleted_at: null, edited_at: '2026-09-20T00:00:00.000Z' })
    server.links.set('s2', { id: 's2', data: link('s2', { title: 'server, older' }), updated_at: stamp(), deleted_at: null, edited_at: '2026-09-01T00:00:00.000Z' })
    store.links.set('s2', { ...link('s2'), title: 'local, newer', updatedAt: '2026-09-22T00:00:00.000Z' })
    const res = await engine.downloadAndDeleteCloudCopy(userId)
    expect(res.links).toBe(2)
    expect(store.links.get('s1')?.title).toBe('only on server')
    expect(store.links.get('s2')?.title).toBe('local, newer')
    expect(server.links.size).toBe(0)
    expect(server.log.some((l) => l === 'sync_push' || l === 'heartbeat')).toBe(false)
  })
})

describe('signed-out local mode', () => {
  let n = 0
  function resetServer() {
    storage.clear()
    server.links.clear()
    server.collections.clear()
    server.pushCalls = 0
    server.onPush = null
    server.access = { entitled: false, consented: false }
    server.log = []
  }
  /** A fresh install: nobody signed in, empty local store. */
  async function signedOut() {
    resetServer()
    expect(await active.ensureStore()).toBeNull()
    const local = getActiveStore()
    local.links.clear()
    local.collections.clear()
    return local
  }
  const outboxKeys = () => [...storage.keys()].filter((k) => k.startsWith('lv-outbox-'))
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id).sort()

  it('saves, lists, edits and deletes without an account', async () => {
    const local = await signedOut()
    expect(local.dbName).toBe(active.LOCAL_DB)
    await db.saveLink(link('l1'), ['read-later'])
    await db.saveLink(link('l2'), [])
    const col = await db.createCollection('Reading')
    expect(ids(await db.listLinks())).toEqual(['l1', 'l2'])
    await db.patchLink('l1', { title: 'edited', collectionId: col.id })
    expect((await db.listLinks()).find((l) => l.id === 'l1')).toMatchObject({ title: 'edited', collectionId: col.id })
    expect(await db.deleteLink('l2')).toBe(true)
    expect(ids(await db.listLinks())).toEqual(['l1'])
    expect(ids(await db.listCollections())).toEqual([col.id])
    // Nothing is queued for upload and no request is made.
    expect(outboxKeys()).toEqual([])
    expect(server.log).toEqual([])
  })

  it('never makes a sync request while signed out', async () => {
    await signedOut()
    await db.saveLink(link('s1'), [])
    expect(await active.syncActiveUser()).toEqual({ ok: false, reason: 'not-signed-in' })
    expect(await active.syncActiveUser(0)).toEqual({ ok: false, reason: 'not-signed-in' })
    expect(await active.activeUser()).toBeNull()
    expect(server.log).toEqual([])
    expect(server.links.size).toBe(0)
  })

  it('signing in merges local links into the account and empties the local store', async () => {
    await signedOut()
    await db.saveLink(link('a'), ['x'])
    await db.saveLink(link('b'), [])
    await db.saveLink(link('gone'), [])
    await db.deleteLink('gone')
    const reading = await db.createCollection('Reading')
    await db.saveLink(link('c', { collectionId: reading.id }), [])
    const fresh = await db.createCollection('Fresh')
    await db.saveLink(link('d', { collectionId: fresh.id }), [])

    // The account already has b's URL and a collection with the same name.
    const userId = `local-user-${++n}`
    const account = await setActiveStore(active.userDbName(userId))
    account.links.set('dup', link('dup', { url: 'https://b.test' }))
    account.collections.set('uc', { id: 'uc', name: 'reading ', createdAt: '2026-01-01T00:00:00.000Z' })

    storage.set('lv_active_user', userId)
    expect(await active.ensureStore()).toBe(userId)
    const store = getActiveStore()
    expect(store.dbName).toBe(active.userDbName(userId))
    expect(ids(await db.listLinks())).toEqual(['a', 'c', 'd', 'dup'])
    expect(store.links.get('a')?.tags).toEqual(['x'])
    expect(store.links.has('gone')).toBe(false)
    // Same-name collection folded into the account's; a new one is added.
    expect(store.collections.has(reading.id)).toBe(false)
    expect(store.links.get('c')?.collectionId).toBe('uc')
    expect(store.collections.get(fresh.id)?.name).toBe('Fresh')
    expect(store.links.get('d')?.collectionId).toBe(fresh.id)

    // Merged rows are queued for upload like any local edit.
    const queued = await outbox.getOutbox(userId)
    expect(ids(queued.link)).toEqual(['a', 'c', 'd'])
    expect(ids(queued.collection)).toEqual([fresh.id])

    // The local store is empty afterwards, so the links can't reappear
    // signed out or be merged into a second account.
    await active.ensureStore(null)
    expect(await db.listLinks()).toEqual([])
    expect(getActiveStore().links.size).toBe(0)
  })

  it('Free: merged links stay on this device; Pro with consent uploads them', async () => {
    await signedOut()
    await db.saveLink(link('m1'), [])
    const userId = `local-user-${++n}`
    storage.set('lv_active_user', userId)
    expect(await active.ensureStore()).toBe(userId)

    expect(await active.syncActiveUser()).toEqual({ ok: false, reason: 'sync-off' })
    expect(server.log).toEqual(['get_sync_access'])
    expect(server.links.size).toBe(0)

    server.access = { entitled: true, consented: true }
    expect((await active.syncActiveUser(0)).ok).toBe(true)
    expect(server.links.has('m1')).toBe(true)
  })

  it('signing out shows the local library; signing back in brings the account back', async () => {
    await signedOut()
    await db.saveLink(link('k1'), [])
    const userId = `local-user-${++n}`
    expect(await active.ensureStore(userId)).toBe(userId)
    expect(ids(await db.listLinks())).toEqual(['k1'])

    storage.delete('lv_active_user')
    expect(await active.ensureStore()).toBeNull()
    expect(await db.listLinks()).toEqual([])
    await db.saveLink(link('k2'), [])

    // Signing in again merges only what was saved while signed out.
    expect(await active.ensureStore(userId)).toBe(userId)
    expect(ids(await db.listLinks())).toEqual(['k1', 'k2'])
  })

  it('a second account does not inherit links already merged into the first', async () => {
    await signedOut()
    await db.saveLink(link('first'), [])
    const alice = `local-user-${++n}`
    const bob = `local-user-${++n}`
    await active.ensureStore(alice)
    await active.ensureStore(null)
    await active.ensureStore(bob)
    expect(await db.listLinks()).toEqual([])
  })
})
