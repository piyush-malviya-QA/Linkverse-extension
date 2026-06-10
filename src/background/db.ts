import { links, collections, waitForReady } from './ydoc'
import type { Link, Collection } from '../types/interfaces'

/** Save a link. If url or originalUrl already exists, return the existing record unchanged. */
export async function saveLink(link: Link, tags: string[]): Promise<Link> {
  await waitForReady()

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
  await waitForReady()
  for (const link of links.values()) {
    if (link.url === url || link.originalUrl === url) return link
  }
  return null
}

/** List all links, sorted by createdAt descending (newest first). */
export async function listLinks(): Promise<Link[]> {
  await waitForReady()
  return [...links.values()].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  )
}

/** Delete a link by id. Returns true if it existed. */
export async function deleteLink(id: string): Promise<boolean> {
  await waitForReady()
  const existed = links.has(id)
  if (existed) links.delete(id)
  return existed
}

/** Update tags and/or collectionId on an existing link. Returns the updated link. */
export async function updateLink(
  id: string,
  fields: { tags?: string[]; collectionId?: string | null }
): Promise<Link> {
  await waitForReady()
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
  await waitForReady()
  return [...collections.values()].sort(
    (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name)
  )
}

/** Save or update a collection. */
export async function saveCollection(collection: Collection): Promise<void> {
  await waitForReady()
  collections.set(collection.id, collection)
}

/** Create a new collection. */
export async function createCollection(name: string): Promise<Collection> {
  await waitForReady()
  const collection: Collection = {
    id: crypto.randomUUID(),
    name,
    sortOrder: collections.size,
    createdAt: new Date().toISOString(),
  }
  collections.set(collection.id, collection)
  return collection
}

/** Seed 3 default collections if none exist. */
export async function ensureDefaultCollections(): Promise<void> {
  await waitForReady()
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
