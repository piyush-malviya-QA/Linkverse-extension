// Tracks locally-originated changes to the active Y.Doc for upload.
//
// Instead of instrumenting every CRUD function, we observe the Yjs maps. Yjs
// transactions carry an `origin`; the sync engine applies pulled rows inside a
// transaction tagged SYNC_ORIGIN, so the observer can ignore those and capture
// only genuinely local edits. The pending ids are persisted per-user in
// chrome.storage.local so they survive service-worker restarts.

import type { Store } from '../ydoc'

export const SYNC_ORIGIN = 'lv-sync'

export interface Outbox {
  link: string[]
  collection: string[]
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

async function read(userId: string): Promise<Outbox> {
  const res = await chrome.storage.local.get(okey(userId))
  return (res[okey(userId)] as Outbox | undefined) ?? { link: [], collection: [] }
}

export function getOutbox(userId: string): Promise<Outbox> {
  return queue(() => read(userId))
}

export function enqueue(userId: string, kind: 'link' | 'collection', ids: string[]): Promise<void> {
  if (ids.length === 0) return Promise.resolve()
  return queue(async () => {
    const o = await read(userId)
    const set = new Set(o[kind])
    for (const id of ids) set.add(id)
    o[kind] = [...set]
    await chrome.storage.local.set({ [okey(userId)]: o })
  })
}

export function removeFromOutbox(userId: string, kind: 'link' | 'collection', ids: string[]): Promise<void> {
  if (ids.length === 0) return Promise.resolve()
  return queue(async () => {
    const o = await read(userId)
    const remove = new Set(ids)
    o[kind] = o[kind].filter(id => !remove.has(id))
    await chrome.storage.local.set({ [okey(userId)]: o })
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
