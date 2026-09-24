// Whether the signed-in account may sync — service-worker side.
//
// Sync is a Pro feature. On Free, links stay in this browser only: nothing is
// uploaded and no sync request is made. A Pro account syncs only after the
// user has accepted the storage notice (SYNC_NOTICE) for their current
// subscription. The server enforces the same rule (can_sync() in the app
// repo's supabase/migrations/20260924120000_pro_gated_sync.sql); this is the
// client-side gate the sync engine checks first, so Free never sends a write.
//
// The answer comes from the get_sync_access RPC (a read) and is cached in
// chrome.storage.local, where the popup reads it for its UI.

import { SYNC_ACCESS_STORAGE_KEY } from '../../shared/supabaseConfig'
import { fetchSyncAccess, type SyncAccessRow } from './restClient'

export interface SyncAccess {
  userId: string
  /** Active Pro subscription. */
  entitled: boolean
  /** Accepted the storage notice for the current subscription. */
  consented: boolean
  /** Rows for this account exist on our servers. */
  hasCloudData: boolean
  checkedAt: number
}

// Re-check a "yes" often, so a lapse stops sync promptly. A "no" rarely
// changes by itself: an upgrade is picked up when the popup opens (forced
// refresh) or when the checkout tab reports success.
const ALLOWED_TTL_MS = 15 * 60_000
const DENIED_TTL_MS = 6 * 60 * 60_000

export async function getCachedSyncAccess(userId: string): Promise<SyncAccess | null> {
  const cached = (await chrome.storage.local.get(SYNC_ACCESS_STORAGE_KEY))[SYNC_ACCESS_STORAGE_KEY] as SyncAccess | undefined
  return cached && cached.userId === userId ? cached : null
}

export function isAllowed(access: SyncAccess | null | undefined): boolean {
  return !!access && access.entitled && access.consented
}

export async function storeSyncAccess(userId: string, row: SyncAccessRow): Promise<SyncAccess> {
  const access: SyncAccess = {
    userId,
    entitled: !!row.entitled,
    consented: !!row.consented,
    hasCloudData: !!row.has_cloud_data,
    checkedAt: Date.now(),
  }
  await chrome.storage.local.set({ [SYNC_ACCESS_STORAGE_KEY]: access })
  return access
}

/** Ask the server; on failure keep the cached answer (null if none). */
export async function refreshSyncAccess(userId: string): Promise<SyncAccess | null> {
  const row = await fetchSyncAccess().catch(() => null)
  if (!row) return getCachedSyncAccess(userId)
  return storeSyncAccess(userId, row)
}

/**
 * The answer for this user, re-fetched when stale. `maxAgeMs` overrides the
 * default TTLs (0 forces a fetch). Null — unknown — means "don't sync".
 */
export async function ensureSyncAccess(userId: string, maxAgeMs?: number): Promise<SyncAccess | null> {
  const cached = await getCachedSyncAccess(userId)
  const ttl = maxAgeMs ?? (isAllowed(cached) ? ALLOWED_TTL_MS : DENIED_TTL_MS)
  if (cached && Date.now() - cached.checkedAt < ttl) return cached
  return refreshSyncAccess(userId)
}

export async function clearSyncAccess(): Promise<void> {
  await chrome.storage.local.remove(SYNC_ACCESS_STORAGE_KEY)
}
