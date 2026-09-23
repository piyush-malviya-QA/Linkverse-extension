// Tracks locally-originated changes to the active Y.Doc for upload.
//
// Instead of instrumenting every CRUD function, we observe the Yjs maps. Yjs
// transactions carry an `origin`; the sync engine applies pulled rows inside a
// transaction tagged SYNC_ORIGIN, so the observer can ignore those and capture
// only genuinely local edits. The pending ids are persisted per-user in
// chrome.storage.local so they survive service-worker restarts.
//
// Every enqueue stamps the id with a fresh sequence number. The push snapshots
// (id, seq) pairs and removes only entries whose seq is unchanged, so an edit
// made while its previous version is being uploaded stays queued.

import type { Store } from '../ydoc'

export const SYNC_ORIGIN = 'lv-sync'

export type Kind = 'link' | 'collection'

export interface OutboxEntry {
  id: string
  seq: number
}

export interface Outbox {
  link: OutboxEntry[]
  collection: OutboxEntry[]
}

interface Stored {
  seq: number
  link: Record<string, number>
  collection: Record<string, number>
}

const okey = (userId: string) => `lv-outbox-${userId}`
const observed = new WeakSet<object>()

// Serialize read-modify-write so rapid observer callbacks don't clobber each other.
let chain: Promise<void> = Promise.resolve()
const queue = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = chain.then(fn, fn)
  chain = run.then(() => {}, () => {})
  return run
}

async function read(userId: string): Promise<Stored> {
  const raw = (await chrome.storage.local.get(okey(userId)))[okey(userId)] as unknown
  if (!raw || typeof raw !== 'object') return { seq: 0, link: {}, collection: {} }
  const r = raw as { seq?: number; link?: unknown; collection?: unknown }
  // Legacy format: { link: string[], collection: string[] }.
  if (Array.isArray(r.link) || Array.isArray(r.collection)) {
    let seq = 0
    const toMap = (ids: unknown) =>
      Object.fromEntries((Array.isArray(ids) ? ids : []).map((id: string) => [id, ++seq]))
    const link = toMap(r.link)
    const collection = toMap(r.collection)
    return { seq, link, collection }
  }
  return {
    seq: r.seq ?? 0,
    link: (r.link as Record<string, number>) ?? {},
    collection: (r.collection as Record<string, number>) ?? {},
  }
}

async function write(userId: string, o: Stored): Promise<void> {
  await chrome.storage.local.set({ [okey(userId)]: o })
}

/** Snapshot of pending entries, for one push. */
export function getOutbox(userId: string): Promise<Outbox> {
  return queue(async () => {
    const o = await read(userId)
    const list = (m: Record<string, number>) => Object.entries(m).map(([id, seq]) => ({ id, seq }))
    return { link: list(o.link), collection: list(o.collection) }
  })
}

export function enqueue(userId: string, kind: Kind, ids: string[]): Promise<void> {
  if (ids.length === 0) return Promise.resolve()
  return queue(async () => {
    const o = await read(userId)
    for (const id of ids) o[kind][id] = ++o.seq
    await write(userId, o)
  })
}

/** Remove entries from a snapshot; an id re-enqueued since then is kept. */
export function removeFromOutbox(userId: string, kind: Kind, entries: OutboxEntry[]): Promise<void> {
  if (entries.length === 0) return Promise.resolve()
  return queue(async () => {
    const o = await read(userId)
    for (const e of entries) {
      if (o[kind][e.id] === e.seq) delete o[kind][e.id]
    }
    await write(userId, o)
  })
}

/**
 * Start capturing local edits on this store into the user's outbox. Must be
 * called AFTER the store has loaded from IndexedDB (post setActiveStore), so the
 * bulk initial load doesn't get mistaken for local edits.
 */
export function attachOutboxObserver(store: Store, userId: string): void {
  if (observed.has(store.doc)) return
  observed.add(store.doc)

  store.links.observe((event, txn) => {
    if ((txn as { origin?: unknown }).origin === SYNC_ORIGIN) return
    void enqueue(userId, 'link', [...event.keysChanged])
  })
  store.collections.observe((event, txn) => {
    if ((txn as { origin?: unknown }).origin === SYNC_ORIGIN) return
    void enqueue(userId, 'collection', [...event.keysChanged])
  })
}
