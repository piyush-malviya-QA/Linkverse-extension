import * as Y from 'yjs'
import { IndexeddbPersistence } from 'y-indexeddb'
import type { Link, Collection } from '../types/interfaces'

// The local data store is scoped per signed-in user: each user gets their own
// IndexedDB database (`linkverse-u-<userId>`), so different accounts never see
// each other's links. Only one store is "active" at a time; the service worker
// switches it via setActiveStore() when the active user changes.

export interface Store {
  dbName: string
  doc: Y.Doc
  links: Y.Map<Link>
  collections: Y.Map<Collection>
  persistence: IndexeddbPersistence
  whenReady: Promise<void>
}

// whenReady uses the library's built-in whenSynced promise which resolves when
// state is loaded from IndexedDB. Add a 5s timeout as a safety net (e.g. private
// browsing, quota exceeded) so the extension doesn't hang.
const READY_TIMEOUT_MS = 5_000

/** Open (or create) the IndexedDB-backed Y.Doc store for a database name. */
export function openStore(dbName: string): Store {
  const doc = new Y.Doc()
  const links = doc.getMap<Link>('links')
  const collections = doc.getMap<Collection>('collections')
  const persistence = new IndexeddbPersistence(dbName, doc)

  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error(`[Linkverse] IndexedDB sync timed out after 5s (${dbName})`)), READY_TIMEOUT_MS)
  )
  const whenReady = Promise.race([persistence.whenSynced, timeout])
    .then(() => undefined)
    .catch(() => {
      // IDB unavailable (private browsing, quota, corrupted) — proceed in-memory.
    })

  return { dbName, doc, links, collections, persistence, whenReady }
}

let active: Store | null = null
// Single-flight chain so concurrent switches (or a switch racing CRUD right
// after a service-worker restart) serialize cleanly instead of tearing down a
// store mid-open.
let pending: { dbName: string; promise: Promise<Store> } | null = null

/** The currently-active store. Throws if setActiveStore() hasn't run yet. */
export function getActiveStore(): Store {
  if (!active) throw new Error('[Linkverse] No active store — setActiveStore() must run first')
  return active
}

/**
 * Make `dbName` the active store, tearing down the previous one. Resolves once
 * the new store has loaded from IndexedDB. Data is durable in IDB across swaps.
 */
export async function setActiveStore(dbName: string): Promise<Store> {
  if (active && active.dbName === dbName && !pending) {
    await active.whenReady
    return active
  }
  if (pending && pending.dbName === dbName) {
    return pending.promise
  }

  const prior = pending?.promise
  const promise = (async () => {
    if (prior) await prior.catch(() => {})
    if (active && active.dbName === dbName) {
      await active.whenReady
      return active
    }
    if (active && active.dbName !== dbName) {
      try { active.persistence.destroy() } catch { /* ignore */ }
      try { active.doc.destroy() } catch { /* ignore */ }
    }
    const store = openStore(dbName)
    active = store
    await store.whenReady
    return store
  })()

  pending = { dbName, promise }
  try {
    return await promise
  } finally {
    if (pending && pending.promise === promise) pending = null
  }
}
