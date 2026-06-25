import { getActiveStore } from './ydoc'
import type { Link, Collection } from '../types/interfaces'

// All CRUD operates on the currently-active per-user store. The service worker
// activates the right store (via ensureUserStore) before invoking any of these.
async function store() {
  const s = getActiveStore()
  await s.whenReady
  return s
}

/** Save a link. If url or originalUrl already exists, return the existing record unchanged. */
export async function saveLink(link: Link, tags: string[]): Promise<Link> {
  const { links } = await store()

  const existing = await findByUrl(link.url)
    ?? (link.originalUrl ? await findByUrl(link.originalUrl) : null)

  if (existing) return existing

  if (!link.id) throw new Error('saveLink: link.id is required')
  const record: Link = { ...link, tags: tags.length ? tags : link.tags }
  links.set(record.id, record)
  return record
}

/** Find a link by exact URL or originalUrl. Returns null if not found. */
export async function findByUrl(url: string): Promise<Link | null> {
  const { links } = await store()
  for (const link of links.values()) {
    if (link.url === url || link.originalUrl === url) return link
  }
  return null
}

/** List all links, sorted by createdAt descending (newest first). */
export async function listLinks(): Promise<Link[]> {
  const { links } = await store()
  return [...links.values()].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  )
}

/** Delete a link by id. Returns true if it existed. */
export async function deleteLink(id: string): Promise<boolean> {
  const { links } = await store()
  const existed = links.has(id)
  if (existed) links.delete(id)
  return existed
}

/** Update tags and/or collectionId on an existing link. Returns the updated link. */
export async function updateLink(
  id: string,
  fields: { tags?: string[]; collectionId?: string | null }
): Promise<Link> {
  const { links } = await store()
  const existing = links.get(id)
  if (!existing) throw new Error(`Link not found: ${id}`)

  const updated: Link = { ...existing }
  if (fields.tags !== undefined) updated.tags = fields.tags
  if (fields.collectionId !== undefined) updated.collectionId = fields.collectionId ?? undefined

  links.set(id, updated)
  return updated
}

/** List all collections, sorted by sortOrder then name. */
export async function listCollections(): Promise<Collection[]> {
  const { collections } = await store()
  return [...collections.values()].sort(
    (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name)
  )
}

/** Save or update a collection. */
export async function saveCollection(collection: Collection): Promise<void> {
  const { collections } = await store()
  collections.set(collection.id, collection)
}

/** Create a new collection. */
export async function createCollection(name: string): Promise<Collection> {
  const { collections } = await store()
  const collection: Collection = {
    id: crypto.randomUUID(),
    name,
    sortOrder: collections.size,
    createdAt: new Date().toISOString(),
  }
  collections.set(collection.id, collection)
  return collection
}

/** Rename a collection. Returns the updated collection. */
export async function renameCollection(id: string, name: string): Promise<Collection> {
  const { collections } = await store()
  const existing = collections.get(id)
  if (!existing) throw new Error(`Collection not found: ${id}`)
  const updated: Collection = { ...existing, name }
  collections.set(id, updated)
  return updated
}

/**
 * Delete a collection. Links that belonged to it are kept but uncategorized
 * (their collectionId is cleared). Returns true if the collection existed.
 */
export async function deleteCollection(id: string): Promise<boolean> {
  const { links, collections } = await store()
  const existed = collections.has(id)
  if (!existed) return false
  collections.delete(id)
  for (const link of links.values()) {
    if (link.collectionId === id) {
      links.set(link.id, { ...link, collectionId: undefined })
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
    const tags = link.tags ?? []
    if (!tags.includes(from)) continue
    const next = tags.map(t => (t === from ? to : t))
    const deduped = [...new Set(next)]
    links.set(link.id, { ...link, tags: deduped })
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
    const tags = link.tags ?? []
    if (!tags.includes(target)) continue
    links.set(link.id, { ...link, tags: tags.filter(t => t !== target) })
    changed++
  }
  return changed
}

/** Seed 3 default collections if none exist. */
export async function ensureDefaultCollections(): Promise<void> {
  const { collections } = await store()
  if (collections.size > 0) return
  const defaults = [
    { id: crypto.randomUUID(), name: 'Reading', color: '#5E6AD2', sortOrder: 0, createdAt: new Date().toISOString() },
    { id: crypto.randomUUID(), name: 'Work', color: '#E5484D', sortOrder: 1, createdAt: new Date().toISOString() },
    { id: crypto.randomUUID(), name: 'Personal', color: '#16A34A', sortOrder: 2, createdAt: new Date().toISOString() },
  ]
  for (const col of defaults) {
    collections.set(col.id, col)
  }
}
