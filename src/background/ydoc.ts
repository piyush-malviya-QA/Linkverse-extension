import * as Y from 'yjs'
import { IndexeddbPersistence } from 'y-indexeddb'
import type { Link, Collection } from '../types/interfaces'

export const ydoc = new Y.Doc()
export const links = ydoc.getMap<Link>('links')
export const collections = ydoc.getMap<Collection>('collections')

export const persistence = new IndexeddbPersistence('linkverse', ydoc)

// waitForReady uses the library's built-in whenSynced promise which resolves
// when state is loaded from IndexedDB. Add a 5s timeout as a safety net
// (e.g. private browsing, quota exceeded) so the extension doesn't hang.
const READY_TIMEOUT_MS = 5_000

export async function waitForReady(): Promise<void> {
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('[Linkverse] IndexedDB sync timed out after 5s')), READY_TIMEOUT_MS)
  )
  await Promise.race([persistence.whenSynced, timeout]).catch(() => {
    // IDB unavailable (private browsing, quota, corrupted) — proceed in-memory
  })
}
