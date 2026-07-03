// Extension sync engine — runs in the service worker.
//
// Pull remote changes (since a per-table cursor) into the active Y.Doc, then
// push the outbox. Records are stored server-side as plaintext JSON (no
// client-side encryption, no passphrase) — the Supabase database's row-level
// security is what keeps a user's rows private. Conflict resolution is
// Last-Write-Wins on the server-stamped updated_at. Remote rows are applied
// inside a SYNC_ORIGIN transaction so the outbox observer doesn't echo them
// back.
//
// After a successful cycle, best-effort reports this device to
// `device_sync_state` so a "which of my devices are caught up" view (e.g. the
// mobile app's SyncStatus screen) can see the extension too.

import { getActiveStore } from '../ydoc'
import { getDeviceId, getDeviceName } from '../../shared/deviceId'
import { SUBSCRIPTION_STORAGE_KEY } from '../../shared/supabaseConfig'
import {
  selectChanges,
  upsertRows,
  reportDeviceSynced,
  fetchSubscriptionStatus,
  type RemoteRow,
  type UploadRow,
} from './restClient'
import { getOutbox, enqueue, removeFromOutbox, SYNC_ORIGIN } from './outbox'
import type { Link, Collection } from '../../types/interfaces'

const PAGE = 200
const EPOCH = '1970-01-01T00:00:00.000Z'
const cursorKey = (userId: string, table: string) => `lv-cursor-${userId}-${table}`

type Table = 'links' | 'collections'

let syncing = false

const ms = (iso?: string): number => {
  if (!iso) return 0
  const t = Date.parse(iso)
  return isNaN(t) ? 0 : t
}

async function getCursor(userId: string, table: Table): Promise<string> {
  const k = cursorKey(userId, table)
  const res = await chrome.storage.local.get(k)
  return (res[k] as string | undefined) ?? EPOCH
}

async function setCursor(userId: string, table: Table, value: string): Promise<void> {
  await chrome.storage.local.set({ [cursorKey(userId, table)]: value })
}

/** One pull/push cycle for the user. */
export async function runSync(userId: string): Promise<{ ok: boolean; reason?: string }> {
  if (syncing) return { ok: false, reason: 'busy' }
  syncing = true
  try {
    await migrateOnce(userId)
    const linksChanged = await pull('links', userId)
    await pull('collections', userId)
    // Dedup is a full-table scan — only worth running when a link actually
    // came in. Most cycles pull zero rows, so this skips it most of the time.
    if (linksChanged) dedupeLinks()
    await push(userId)
    await reportDeviceSyncedSafe(userId)
    await refreshSubscriptionStatusSafe()
    return { ok: true }
  } catch (e) {
    return { ok: false, reason: (e as Error).message }
  } finally {
    syncing = false
  }
}

/**
 * Best-effort heartbeat: record that this device is caught up as of now, so
 * other devices (or the mobile app's SyncStatus screen) can tell if everyone
 * is in sync. Never throws — a failed heartbeat write must not fail the sync.
 */
async function reportDeviceSyncedSafe(userId: string): Promise<void> {
  try {
    const deviceId = await getDeviceId()
    await reportDeviceSynced(userId, deviceId, getDeviceName())
  } catch {
    // Non-fatal — sync itself already succeeded by the time this runs.
  }
}

/**
 * Best-effort: cache the current subscription status in chrome.storage.local
 * so the popup (ProfilePanel) can show a "Pro" badge without needing a
 * Realtime socket (MV3 service workers can't hold one — this piggybacks on
 * the existing poll cycle instead, same as link sync).
 */
async function refreshSubscriptionStatusSafe(): Promise<void> {
  try {
    const status = await fetchSubscriptionStatus()
    await chrome.storage.local.set({ [SUBSCRIPTION_STORAGE_KEY]: status })
  } catch {
    // Non-fatal.
  }
}

/**
 * First sync for this user: enqueue every existing local record so a library
 * that predates sync gets uploaded. Guarded by a chrome.storage flag.
 */
async function migrateOnce(userId: string): Promise<void> {
  const flag = `lv-migrated-${userId}`
  const res = await chrome.storage.local.get(flag)
  if (res[flag]) return
  const store = getActiveStore()
  await enqueue(userId, 'link', [...store.links.keys()])
  await enqueue(userId, 'collection', [...store.collections.keys()])
  await chrome.storage.local.set({ [flag]: true })
}

/**
 * Collapse duplicate live links sharing a URL: keep the lexicographically
 * smallest id, soft-delete the rest. Deterministic, so all devices converge on
 * the same survivor. Writes are NOT in a SYNC_ORIGIN transaction, so the outbox
 * observer enqueues the tombstones for upload.
 */
function dedupeLinks(): void {
  const store = getActiveStore()
  const byUrl = new Map<string, string[]>()
  for (const [id, link] of store.links.entries()) {
    if (link.deletedAt) continue
    const arr = byUrl.get(link.url) ?? []
    arr.push(id)
    byUrl.set(link.url, arr)
  }
  const ts = new Date().toISOString()
  for (const ids of byUrl.values()) {
    if (ids.length < 2) continue
    ids.sort() // keep ids[0] (smallest), tombstone the rest
    for (const id of ids.slice(1)) {
      const link = store.links.get(id)
      if (link) store.links.set(id, { ...link, deletedAt: ts, updatedAt: ts })
    }
  }
}

/** Returns true if the row was actually written locally (false if skipped: malformed, or local copy already newer). */
function applyRow(table: Table, row: RemoteRow): boolean {
  const store = getActiveStore()
  const record = row.data as (Link | Collection | null | undefined)
  if (!record || typeof record !== 'object') {
    // Malformed / empty payload — skip, don't fail the sync.
    return false
  }
  // Server columns are authoritative for the sync metadata.
  record.updatedAt = row.updated_at
  record.deletedAt = row.deleted_at ?? undefined

  if (table === 'links') {
    const link = record as Link
    const local = store.links.get(link.id)
    if (!local || ms(row.updated_at) >= ms(local.updatedAt ?? local.createdAt)) {
      store.doc.transact(() => store.links.set(link.id, link), SYNC_ORIGIN)
      return true
    }
    return false
  } else {
    const col = record as Collection
    const local = store.collections.get(col.id)
    if (!local || ms(row.updated_at) >= ms(local.updatedAt ?? local.createdAt)) {
      store.doc.transact(() => store.collections.set(col.id, col), SYNC_ORIGIN)
      return true
    }
    return false
  }
}

/** Returns true if at least one row was actually applied (used to decide whether dedup is worth running). */
async function pull(table: Table, userId: string): Promise<boolean> {
  let cursor = await getCursor(userId, table)
  let appliedAny = false
  for (;;) {
    const rows = await selectChanges(table, userId, cursor, PAGE)
    for (const row of rows) {
      if (applyRow(table, row)) appliedAny = true
      if (ms(row.updated_at) > ms(cursor)) cursor = row.updated_at
    }
    await setCursor(userId, table, cursor)
    if (rows.length < PAGE) break
  }
  return appliedAny
}

async function push(userId: string): Promise<void> {
  const outbox = await getOutbox(userId)
  await pushKind('links', outbox.link, userId)
  await pushKind('collections', outbox.collection, userId)
}

async function pushKind(table: Table, ids: string[], userId: string): Promise<void> {
  if (ids.length === 0) return
  const store = getActiveStore()
  const kind = table === 'links' ? 'link' : 'collection'

  const payload: UploadRow[] = []
  const present: string[] = []
  const missing: string[] = []

  for (const id of ids) {
    const rec = table === 'links' ? store.links.get(id) : store.collections.get(id)
    if (!rec) {
      missing.push(id)
      continue
    }
    payload.push({
      id,
      user_id: userId,
      data: rec,
      deleted_at: rec.deletedAt ?? null,
    })
    present.push(id)
  }

  if (missing.length) await removeFromOutbox(userId, kind, missing)
  if (payload.length === 0) return

  const rows = await upsertRows(table, payload)
  for (const row of rows) applyRow(table, row)
  await removeFromOutbox(userId, kind, present)
}
