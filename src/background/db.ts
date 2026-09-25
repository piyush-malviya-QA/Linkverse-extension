import { getActiveStore } from './ydoc'
import type { Link, Collection } from '../types/interfaces'
import { nowIso as now } from './sync/clock'
import { defaultCollectionRecords } from './sync/contract'
import { cleanUrl } from '../utils/urlCleaner'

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

/** Fields the UI may edit on a link. Every change bumps updatedAt, which is the
 * LWW clock the sync engine pushes — so these sync to mobile unchanged. */
export type LinkPatch = Partial<Pick<Link,
  'title' | 'image' | 'tags' | 'pinned' | 'state' | 'reminderChoice' | 'nextResurfaceAt'
  | 'resurfaceEnabled' | 'resurfaceIntervalIdx' | 'skipResurface'
>> & { collectionId?: string | null; readAt?: string | null; imageExpiresAt?: string | null }

function applyPatch(existing: Link, patch: LinkPatch): Link {
  const updated: Link = { ...existing, updatedAt: now() }
  for (const [key, value] of Object.entries(patch) as [keyof LinkPatch, unknown][]) {
    if (value === undefined) continue
    // null clears the field (e.g. "mark unread" drops readAt).
    if (value === null) { delete (updated as unknown as Record<string, unknown>)[key]; continue }
    if (key === 'collectionId') updated.collectionId = (value as string | null) ?? undefined
    else if (key === 'title') updated.title = String(value).trim() || existing.title
    else (updated as unknown as Record<string, unknown>)[key] = value
  }
  return updated
}

/** Patch a live link. Returns the updated link. */
export async function patchLink(id: string, patch: LinkPatch): Promise<Link> {
  const { links } = await store()
  const existing = links.get(id)
  if (!existing || existing.deletedAt) throw new Error(`Link not found: ${id}`)
  const updated = applyPatch(existing, patch)
  links.set(id, updated)
  return updated
}

/** Update tags and/or collectionId on an existing link. Returns the updated link. */
export function updateLink(
  id: string,
  fields: { tags?: string[]; collectionId?: string | null }
): Promise<Link> {
  return patchLink(id, fields)
}

/** Apply one patch to many links in a single transaction. Returns the updated links. */
export async function bulkPatchLinks(ids: string[], patch: LinkPatch): Promise<Link[]> {
  const s = await store()
  const out: Link[] = []
  s.doc.transact(() => {
    for (const id of ids) {
      const existing = s.links.get(id)
      if (!existing || existing.deletedAt) continue
      const updated = applyPatch(existing, patch)
      s.links.set(id, updated)
      out.push(updated)
    }
  })
  return out
}

/** Soft-delete many links. Returns how many live links were deleted. */
export async function bulkDeleteLinks(ids: string[]): Promise<number> {
  const s = await store()
  let n = 0
  s.doc.transact(() => {
    for (const id of ids) {
      const existing = s.links.get(id)
      if (!existing || existing.deletedAt) continue
      s.links.set(id, { ...existing, deletedAt: now(), updatedAt: now() })
      n++
    }
  })
  return n
}

/** Undo a soft delete: clears the tombstone with a fresh edit time so the
 * revival wins LWW on every device. Returns the restored links. */
export async function restoreLinks(ids: string[]): Promise<Link[]> {
  const s = await store()
  const out: Link[] = []
  s.doc.transact(() => {
    for (const id of ids) {
      const existing = s.links.get(id)
      if (!existing || !existing.deletedAt) continue
      const { deletedAt: _gone, ...rest } = existing
      const restored: Link = { ...rest, updatedAt: now() }
      s.links.set(id, restored)
      out.push(restored)
    }
  })
  return out
}

/** Look up a live link for a raw tab URL, trying the cleaned form SAVE_LINK
 * stores first, then the raw URL. */
export async function lookupUrl(rawUrl: string): Promise<Link | null> {
  const cleaned = cleanUrl(rawUrl) || rawUrl
  return (await findByUrl(cleaned)) ?? (cleaned !== rawUrl ? await findByUrl(rawUrl) : null)
}

/** Insert links from an export file, skipping URLs that are already saved.
 * Returns how many were added. */
export async function importLinks(incoming: Link[]): Promise<number> {
  const s = await store()
  const known = new Set<string>()
  for (const l of s.links.values()) {
    if (l.deletedAt) continue
    known.add(l.url)
    if (l.originalUrl) known.add(l.originalUrl)
  }
  let added = 0
  s.doc.transact(() => {
    for (const raw of incoming) {
      if (!raw || typeof raw.url !== 'string' || known.has(raw.url)) continue
      const id = typeof raw.id === 'string' && !s.links.has(raw.id) ? raw.id : crypto.randomUUID()
      const { deletedAt: _d, ...rest } = raw
      s.links.set(id, {
        ...rest,
        id,
        title: raw.title || raw.url,
        description: raw.description ?? '',
        domain: raw.domain || safeHost(raw.url),
        status: raw.status ?? 'unknown',
        createdAt: raw.createdAt || now(),
        updatedAt: now(),
      })
      known.add(raw.url)
      added++
    }
  })
  return added
}

function safeHost(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' }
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

/** Persist a new collection order (ids in display order). */
export async function reorderCollections(ids: string[]): Promise<Collection[]> {
  const s = await store()
  s.doc.transact(() => {
    ids.forEach((id, i) => {
      const c = s.collections.get(id)
      if (!c || c.deletedAt || c.sortOrder === i) return
      s.collections.set(id, { ...c, sortOrder: i, updatedAt: now() })
    })
  })
  return listCollections()
}

/** Set a collection's colour (hex from COLLECTION_SWATCHES). */
export async function setCollectionColor(id: string, color: string): Promise<Collection> {
  const { collections } = await store()
  const existing = collections.get(id)
  if (!existing) throw new Error(`Collection not found: ${id}`)
  const updated: Collection = { ...existing, color, updatedAt: now() }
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
