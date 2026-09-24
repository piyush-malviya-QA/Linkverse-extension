// Extension sync engine — runs in the service worker.
//
// Pull remote changes (keyset cursor on the server's updated_at, id) into the
// active Y.Doc, then push the outbox, via the sync_pull / sync_push RPCs.
// Records are plaintext JSON server-side; RLS keeps a user's rows private.
//
// Conflicts are Last-Write-Wins on edited_at (when the record was last edited
// on some device), enforced server-side by sync_push and locally by
// contract.remoteWins. Locally that clock is each record's `updatedAt`: local
// writes stamp it with the (skew-corrected) edit time, and remote applies set
// it to the row's edited_at. Remote rows are applied inside a SYNC_ORIGIN
// transaction so the outbox observer doesn't echo them back.
//
// Every rule that decides a winner or a dedup survivor comes from ./contract,
// which is byte-identical to the mobile app's copy.
//
// Sync is Pro-only and needs the user's storage consent: runSync checks
// ./access before touching the network and does nothing for a Free or
// not-yet-consented account. The server enforces the same rule.

import { getActiveStore } from '../ydoc'
import { getDeviceId, getDeviceName } from '../../shared/deviceId'
import { SUBSCRIPTION_STORAGE_KEY, SYNC_NOTICE_VERSION, preCheckoutConsentKey } from '../../shared/supabaseConfig'
import { ensureDefaultCollections } from '../db'
import {
  syncPull,
  syncPush,
  reportDeviceSynced,
  fetchSubscriptionStatus,
  setDeviceIdHeader,
  acceptSyncConsent,
  deleteMyCloudData,
  selectOwnRows,
  isSyncNotAllowedError,
  type RemoteRow,
  type UploadRow,
} from './restClient'
import { getOutbox, enqueue, removeFromOutbox, SYNC_ORIGIN, type Kind, type OutboxEntry } from './outbox'
import { setClockSkewMs, nowIso } from './clock'
import { ensureSyncAccess, getCachedSyncAccess, isAllowed, refreshSyncAccess, storeSyncAccess } from './access'
import {
  SYNC_PAGE,
  advanceCursor,
  backoffMs,
  chunk,
  parseCursor,
  planDedupe,
  remoteWins,
  type Cursor,
} from './contract'
import type { Link, Collection } from '../../types/interfaces'

type Table = 'links' | 'collections'

const HEARTBEAT_INTERVAL_MS = 10 * 60_000
const SUBSCRIPTION_INTERVAL_MS = 6 * 60 * 60_000
// Minimum gap for forced refreshes (popup open), so repeated opens or
// re-renders can't turn into a burst of RPCs.
const SUBSCRIPTION_FORCE_MIN_MS = 60_000

const cursorKey = (userId: string, table: Table) => `lv-cursor-${userId}-${table}`
const migratedKey = (userId: string) => `lv-migrated-${userId}`
const defaultsKey = (userId: string) => `lv-defaults-checked-${userId}`
// One-time full re-pull: the old strict `updated_at > cursor` pull skipped
// rows that shared a timestamp past the first page.
const repullKey = (userId: string) => `lv-cursor-repull-v1-${userId}`
const HEARTBEAT_AT_KEY = 'lv-heartbeat-at'
const SUBSCRIPTION_AT_KEY = 'lv-subscription-checked-at'

async function getFlag(key: string): Promise<unknown> {
  return (await chrome.storage.local.get(key))[key]
}

// ── Scheduling state ────────────────────────────────────────────────────────
let syncing = false
let rerunRequested = false
let consecutiveFailures = 0

// Rows this device just pushed come straight back on the next pull; they are
// already applied from the push response, so the pull skips exact echoes.
const recentEchoes = new Set<string>()
const echoKey = (table: Table, r: RemoteRow) => `${table}|${r.id}|${r.edited_at ?? ''}|${r.deleted_at ?? ''}`
const MAX_ECHOES = 5_000

/** How long timer-driven syncs should wait after failures (0 when healthy). */
export function getRetryDelayMs(): number {
  return backoffMs(consecutiveFailures)
}

/**
 * One pull/push cycle for the user. A call that arrives while a cycle is in
 * flight marks a re-run instead of being dropped, so an edit made mid-sync is
 * pushed right after the current cycle.
 */
export async function runSync(userId: string): Promise<{ ok: boolean; reason?: string }> {
  if (syncing) {
    rerunRequested = true
    return { ok: true, reason: 'queued' }
  }
  syncing = true
  // Cleared here, not per iteration: a call that arrives while the access
  // check below is in flight still gets its own cycle.
  rerunRequested = false
  let result: { ok: boolean; reason?: string } = { ok: true }
  try {
    // The gate: no pull, push or heartbeat unless this account is Pro and
    // has accepted the storage notice.
    if (!isAllowed(await ensureSyncAccess(userId))) {
      rerunRequested = false
      return SYNC_OFF
    }
    for (;;) {
      try {
        await runCycle(userId)
        consecutiveFailures = 0
        result = { ok: true }
      } catch (e) {
        if (isSyncNotAllowedError(e)) {
          // Pro lapsed or consent was withdrawn on another device.
          await refreshSyncAccess(userId)
          result = SYNC_OFF
          break
        }
        consecutiveFailures++
        result = { ok: false, reason: (e as Error).message }
        break
      }
      if (!rerunRequested) break
      rerunRequested = false
    }
  } finally {
    syncing = false
  }
  return result
}

export const SYNC_OFF = { ok: false, reason: 'sync-off' } as const

/**
 * The user accepted the storage notice: record consent, then upload the whole
 * local library (including links saved before upgrading) and pull everything
 * the account already has.
 */
export async function enableSync(userId: string): Promise<{ ok: boolean; reason?: string }> {
  const row = await acceptSyncConsent(SYNC_NOTICE_VERSION)
  // Reset before publishing the new answer, so any sync it lets through
  // already starts from scratch.
  await resetSyncProgress(userId)
  await storeSyncAccess(userId, row)
  await chrome.storage.local.remove(preCheckoutConsentKey(userId))
  return runSync(userId)
}

/**
 * Forget what this browser has sent and seen, so the next sync re-queues every
 * local record and re-pulls from the start. Used whenever sync is (re)enabled:
 * the server copy may have been deleted while sync was off, and LWW makes
 * re-sending unchanged rows a no-op.
 */
export async function resetSyncProgress(userId: string): Promise<void> {
  recentEchoes.clear()
  await chrome.storage.local.remove([migratedKey(userId), cursorKey(userId, 'links'), cursorKey(userId, 'collections')])
}

const DOWNLOAD_PAGE = 500

/**
 * Bring the server copy into this browser (LWW, so nothing newer here is
 * overwritten), then delete everything this account has on our servers.
 * Works on Free: reading and deleting your own rows is always allowed; only
 * uploading needs Pro. Sync stays off afterwards until the user opts in again.
 */
export async function downloadAndDeleteCloudCopy(userId: string): Promise<{ links: number; collections: number }> {
  if (syncing) throw new Error('A sync is in progress. Try again in a moment.')
  let linksApplied = false
  // Collections first: links reference them.
  for (const table of ['collections', 'links'] as const) {
    for (let offset = 0; ; offset += DOWNLOAD_PAGE) {
      const rows = await selectOwnRows(table, offset, DOWNLOAD_PAGE)
      if (applyRows(table, rows) && table === 'links') linksApplied = true
      if (rows.length < DOWNLOAD_PAGE) break
    }
  }
  if (linksApplied) dedupeLinks()
  const result = await deleteMyCloudData()
  await resetSyncProgress(userId)
  await refreshSyncAccess(userId)
  return result
}

async function runCycle(userId: string): Promise<void> {
  setDeviceIdHeader(await getDeviceId())
  await migrateOnce(userId)
  if (!(await getFlag(repullKey(userId)))) {
    await chrome.storage.local.remove([cursorKey(userId, 'links'), cursorKey(userId, 'collections')])
    await chrome.storage.local.set({ [repullKey(userId)]: true })
  }

  const pulled = await pull(userId)
  if (pulled.linksApplied) dedupeLinks()

  // Seed the shared starter collections only once the account's real state is
  // known, and only into an account that has no collections at all.
  if (!(await getFlag(defaultsKey(userId)))) {
    await ensureDefaultCollections()
    await chrome.storage.local.set({ [defaultsKey(userId)]: true })
  }

  // Re-checked before the upload: consent can be withdrawn mid-cycle.
  if (!isAllowed(await getCachedSyncAccess(userId))) return
  const pushed = await push(userId)
  await reportDeviceSyncedSafe(userId, pulled.rows + pushed > 0)
}

/** Heartbeat for the "which devices are caught up" view. Throttled; never throws. */
async function reportDeviceSyncedSafe(userId: string, changed: boolean): Promise<void> {
  try {
    const last = Number(await getFlag(HEARTBEAT_AT_KEY)) || 0
    if (!changed && Date.now() - last < HEARTBEAT_INTERVAL_MS) return
    await reportDeviceSynced(userId, await getDeviceId(), getDeviceName())
    await chrome.storage.local.set({ [HEARTBEAT_AT_KEY]: Date.now() })
  } catch {
    // Non-fatal — sync itself already succeeded by the time this runs.
  }
}

/**
 * Cache the subscription status for the popup's "Pro" badge (MV3 service
 * workers can't hold a Realtime socket). Status changes rarely, so this runs
 * at most every few hours; refreshSubscriptionNow() forces it on popup open
 * (still at most once a minute).
 */
async function refreshSubscriptionStatusSafe(force = false): Promise<void> {
  try {
    const last = Number(await getFlag(SUBSCRIPTION_AT_KEY)) || 0
    if (Date.now() - last < (force ? SUBSCRIPTION_FORCE_MIN_MS : SUBSCRIPTION_INTERVAL_MS)) return
    const status = await fetchSubscriptionStatus()
    await chrome.storage.local.set({ [SUBSCRIPTION_STORAGE_KEY]: status, [SUBSCRIPTION_AT_KEY]: Date.now() })
  } catch {
    // Non-fatal.
  }
}

export function refreshSubscriptionNow(): Promise<void> {
  return refreshSubscriptionStatusSafe(true)
}

/** Rate-limited plan-status refresh; runs whether or not the account syncs. */
export function refreshSubscriptionStatus(): Promise<void> {
  return refreshSubscriptionStatusSafe(false)
}

/**
 * First sync for this user: enqueue every existing local record so a library
 * that predates sync gets uploaded. Guarded by a chrome.storage flag.
 */
async function migrateOnce(userId: string): Promise<void> {
  if (await getFlag(migratedKey(userId))) return
  const store = getActiveStore()
  await enqueue(userId, 'link', [...store.links.keys()])
  await enqueue(userId, 'collection', [...store.collections.keys()])
  await chrome.storage.local.set({ [migratedKey(userId)]: true })
}

/**
 * Collapse duplicate live links (same canonical URL) using the shared
 * contract, so the extension and the mobile app always pick the same
 * survivor. Writes are local edits (not SYNC_ORIGIN), so the outbox observer
 * queues the merged survivor and the losers' tombstones for upload.
 */
function dedupeLinks(): void {
  const store = getActiveStore()
  const groups = planDedupe([...store.links.values()])
  if (groups.length === 0) return
  const ts = nowIso()
  store.doc.transact(() => {
    for (const { survivor, losers, changes } of groups) {
      for (const l of losers) store.links.set(l.id, { ...l, deletedAt: ts, updatedAt: ts })
      if (Object.keys(changes).length > 0) {
        store.links.set(survivor.id, { ...survivor, ...(changes as Partial<Link>), updatedAt: ts })
      }
    }
  })
}

// ── Pull ────────────────────────────────────────────────────────────────────

async function loadCursor(userId: string, table: Table): Promise<Cursor> {
  return parseCursor((await getFlag(cursorKey(userId, table))) as string | undefined)
}

async function pull(userId: string): Promise<{ rows: number; linksApplied: boolean }> {
  let links = await loadCursor(userId, 'links')
  let collections = await loadCursor(userId, 'collections')
  let rows = 0
  let linksApplied = false
  let skewMeasured = false

  for (;;) {
    const t0 = Date.now()
    const page = await syncPull({ links, collections }, SYNC_PAGE)
    const t1 = Date.now()
    if (!skewMeasured) {
      const serverMs = Date.parse(page.server_now)
      if (!isNaN(serverMs)) await setClockSkewMs(serverMs - (t0 + t1) / 2)
      skewMeasured = true
    }

    const freshCols = dropEchoes('collections', page.collections)
    const freshLinks = dropEchoes('links', page.links)
    applyRows('collections', freshCols)
    if (applyRows('links', freshLinks)) linksApplied = true
    rows += freshCols.length + freshLinks.length

    // Persist the cursor only after the rows are in the doc; y-indexeddb
    // writes the doc update in the same task, so a restart re-fetches a page
    // rather than skipping one.
    links = advanceCursor(links, page.links)
    collections = advanceCursor(collections, page.collections)
    await chrome.storage.local.set({
      [cursorKey(userId, 'links')]: JSON.stringify(links),
      [cursorKey(userId, 'collections')]: JSON.stringify(collections),
    })

    if (page.links.length < page.limit && page.collections.length < page.limit) break
  }
  return { rows, linksApplied }
}

function dropEchoes(table: Table, rows: RemoteRow[]): RemoteRow[] {
  if (recentEchoes.size === 0) return rows
  return rows.filter((r) => !recentEchoes.delete(echoKey(table, r)))
}

/** Applies server rows, LWW-guarded per row. True if any row was written. */
function applyRows(table: Table, rows: RemoteRow[]): boolean {
  if (rows.length === 0) return false
  const store = getActiveStore()
  const map = table === 'links' ? store.links : store.collections
  let applied = false
  store.doc.transact(() => {
    for (const row of rows) {
      const record = row.data as (Link | Collection | null | undefined)
      if (!record || typeof record !== 'object') continue
      record.updatedAt = row.edited_at ?? row.updated_at
      record.deletedAt = row.deleted_at ?? undefined
      if (!remoteWins(record, map.get(record.id))) continue
      ;(map as { set(id: string, v: Link | Collection): void }).set(record.id, record)
      applied = true
    }
  }, SYNC_ORIGIN)
  return applied
}

// ── Push ────────────────────────────────────────────────────────────────────

async function push(userId: string): Promise<number> {
  const outbox = await getOutbox(userId)
  // Collections first: sync_push drops a link's collectionId when that
  // collection doesn't exist server-side yet.
  const cols = await pushKind('collections', 'collection', outbox.collection, userId)
  const links = await pushKind('links', 'link', outbox.link, userId)
  return cols + links
}

async function pushKind(table: Table, kind: Kind, entries: OutboxEntry[], userId: string): Promise<number> {
  if (entries.length === 0) return 0
  const store = getActiveStore()
  const map = table === 'links' ? store.links : store.collections

  const missing = entries.filter((e) => !map.has(e.id))
  if (missing.length) await removeFromOutbox(userId, kind, missing)

  let pushed = 0
  // Each chunk is committed before the next is sent, so a failure part-way
  // loses nothing that already reached the server.
  for (const batch of chunk(entries.filter((e) => map.has(e.id)), SYNC_PAGE)) {
    const payload: UploadRow[] = batch.map((e) => {
      const rec = map.get(e.id)!
      return {
        id: e.id,
        data: rec,
        deleted_at: rec.deletedAt ?? null,
        edited_at: rec.updatedAt ?? rec.createdAt,
      }
    })
    const serverRows = await syncPush(table, payload)
    // Adopt the server's row for every id (winners and losers alike). A local
    // edit made after the snapshot is newer, so remoteWins keeps it, and the
    // outbox seq guard keeps it queued.
    applyRows(table, serverRows)
    if (recentEchoes.size > MAX_ECHOES) recentEchoes.clear()
    for (const r of serverRows) recentEchoes.add(echoKey(table, r))
    await removeFromOutbox(userId, kind, batch)
    pushed += batch.length
  }
  return pushed
}
