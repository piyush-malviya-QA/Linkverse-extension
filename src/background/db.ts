import { getActiveStore } from './ydoc'
import type { Link, Collection } from '../types/interfaces'
import { nowIso as now } from './sync/clock'
import { defaultCollectionRecords } from './sync/contract'

// All CRUD operates on the currently-active per-user store. The service worker
// activates the right store (via ensureUserStore) before invoking any of these.
async function store() {
  const s = getActiveStore()
  await s.whenReady
  return s
}

/**
 * Save a link. If url or originalUrl already exists (and isn't a soft-deleted
 * tombstone), return the existing record unchanged.
 */
export async function saveLink(link: Link, tags: string[]): Promise<Link> {
  const { links } = await store()

  const existing = await findByUrl(link.url)
    ?? (link.originalUrl ? await findByUrl(link.originalUrl) : null)

  if (existing) return existing

  if (!link.id) throw new Error('saveLink: link.id is required')
  const record: Link = { ...link, tags: tags.length ? tags : link.tags, updatedAt: now() }
  links.set(record.id, record)
  return record
}

/**
 * Find a live link by exact URL or originalUrl. Soft-deleted tombstones are
 * skipped so a previously-deleted URL can be saved again. Returns null if none.
 */
export async function findByUrl(url: string): Promise<Link | null> {
  const { links } = await store()
  for (const link of links.values()) {
    if (link.deletedAt) continue
    if (link.url === url || link.originalUrl === url) return link
  }
  return null
}

/** List all live (non-tombstoned) links, sorted by createdAt descending. */
export async function listLinks(): Promise<Link[]> {
  const { links } = await store()
  return [...links.values()]
    .filter(l => !l.deletedAt)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
}

/**
 * Soft-delete a link by id (sets deletedAt so the tombstone syncs to other
 * devices). Returns true if a live link existed.
 */
export async function deleteLink(id: string): Promise<boolean> {
  const { links } = await store()
  const existing = links.get(id)
  if (!existing || existing.deletedAt) return false
  links.set(id, { ...existing, deletedAt: now(), updatedAt: now() })
  return true
}

/** Update tags and/or collectionId on an existing link. Returns the updated link. */
export async function updateLink(
  id: string,
  fields: { tags?: string[]; collectionId?: string | null }
): Promise<Link> {
  const { links } = await store()
  const existing = links.get(id)
  if (!existing) throw new Error(`Link not found: ${id}`)

  const updated: Link = { ...existing, updatedAt: now() }
  if (fields.tags !== undefined) updated.tags = fields.tags
  if (fields.collectionId !== undefined) updated.collectionId = fields.collectionId ?? undefined

  links.set(id, updated)
  return updated
}

/** List all live (non-tombstoned) collections, sorted by sortOrder then name. */
export async function listCollections(): Promise<Collection[]> {
  const { collections } = await store()
  return [...collections.values()]
    .filter(c => !c.deletedAt)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name))
}

/** Save or update a collection. */
export async function saveCollection(collection: Collection): Promise<void> {
  const { collections } = await store()
  collections.set(collection.id, { ...collection, updatedAt: now() })
}

/** Create a new collection. */
export async function createCollection(name: string): Promise<Collection> {
  const { collections } = await store()
  const collection: Collection = {
    id: crypto.randomUUID(),
    name,
    sortOrder: collections.size,
    createdAt: now(),
    updatedAt: now(),
  }
  collections.set(collection.id, collection)
  return collection
}

/** Rename a collection. Returns the updated collection. */
export async function renameCollection(id: string, name: string): Promise<Collection> {
  const { collections } = await store()
  const existing = collections.get(id)
  if (!existing) throw new Error(`Collection not found: ${id}`)
  const updated: Collection = { ...existing, name, updatedAt: now() }
  collections.set(id, updated)
  return updated
}

/**
 * Soft-delete a collection. Links that belonged to it are kept but uncategorized
 * (collectionId cleared, updatedAt bumped so the change syncs). Returns true if
 * a live collection existed.
 */
export async function deleteCollection(id: string): Promise<boolean> {
  const { links, collections } = await store()
  const existing = collections.get(id)
  if (!existing || existing.deletedAt) return false
  collections.set(id, { ...existing, deletedAt: now(), updatedAt: now() })
  for (const link of links.values()) {
    if (link.collectionId === id) {
      links.set(link.id, { ...link, collectionId: undefined, updatedAt: now() })
    }
  }
  return true
}

/**
 * Rename a tag across every link that uses it. If newName already exists on a
 * link, the two are merged (deduplicated). Returns the number of links changed.
 */
export async function renameTag(oldName: string, newName: string): Promise<number> {
  const { links } = await store()
  const from = oldName.trim()
  const to = newName.trim()
  if (!from || !to || from === to) return 0
  let changed = 0
  for (const link of links.values()) {
    if (link.deletedAt) continue
    const tags = link.tags ?? []
    if (!tags.includes(from)) continue
    const next = tags.map(t => (t === from ? to : t))
    const deduped = [...new Set(next)]
    links.set(link.id, { ...link, tags: deduped, updatedAt: now() })
    changed++
  }
  return changed
}

/** Remove a tag from every link that uses it. Returns the number of links changed. */
export async function deleteTag(name: string): Promise<number> {
  const { links } = await store()
  const target = name.trim()
  if (!target) return 0
  let changed = 0
  for (const link of links.values()) {
    if (link.deletedAt) continue
    const tags = link.tags ?? []
    if (!tags.includes(target)) continue
    links.set(link.id, { ...link, tags: tags.filter(t => t !== target), updatedAt: now() })
    changed++
  }
  return changed
}

/** Seed the shared starter collections into a store that has no collections
 * at all. Called by the sync engine after the first successful pull. */
export async function ensureDefaultCollections(): Promise<boolean> {
  const { collections } = await store()
  // Any row, tombstones included: an account that deleted every collection
  // must not get the starters back.
  if (collections.size > 0) return false
  for (const d of defaultCollectionRecords()) {
    collections.set(d.id, { id: d.id, name: d.name, color: d.color, sortOrder: d.sortOrder, createdAt: d.createdAt, updatedAt: d.editedAt })
  }
  return true
}
