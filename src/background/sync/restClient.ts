// Authenticated Supabase access from the MV3 service worker.
//
// The popup-only supabase-js client can't run here, so we talk to PostgREST and
// GoTrue directly over fetch (which IS available in service workers). The auth
// session that supabase-js persists in chrome.storage.local is read for the
// access token; if it's expired we refresh it via the token endpoint and write
// the new session back so the popup client stays consistent.

import { SUPABASE_URL, SUPABASE_ANON_KEY, AUTH_STORAGE_KEY } from '../../shared/supabaseConfig'
import type { PullCursor } from './contract'

interface StoredSession {
  access_token: string
  refresh_token: string
  expires_at?: number // unix seconds
  [k: string]: unknown
}

const REST = `${SUPABASE_URL}/rest/v1`
const TOKEN_URL = `${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`

async function readSession(): Promise<StoredSession | null> {
  const res = await chrome.storage.local.get(AUTH_STORAGE_KEY)
  const raw = res[AUTH_STORAGE_KEY]
  if (!raw) return null
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    // supabase-js stores the session object directly; tolerate a {currentSession} wrapper.
    const s = (parsed.currentSession ?? parsed) as StoredSession
    return s?.access_token ? s : null
  } catch {
    return null
  }
}

async function refresh(session: StoredSession): Promise<StoredSession | null> {
  const resp = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: session.refresh_token }),
  })
  if (!resp.ok) return null
  const next = (await resp.json()) as StoredSession
  if (!next?.access_token) return null
  // Persist back in the shape supabase-js expects so the popup picks it up.
  await chrome.storage.local.set({ [AUTH_STORAGE_KEY]: JSON.stringify(next) })
  return next
}

function isExpiring(s: StoredSession): boolean {
  return !!s.expires_at && s.expires_at <= Math.floor(Date.now() / 1000) + 30
}

/**
 * Current valid access token, refreshing if it's within 30s of expiry. Null if
 * signed out. Refresh tokens are single-use, so the refresh runs under the
 * same Web Lock supabase-js uses in the popup ("lock:<storageKey>", see
 * shared/supabase.ts) and re-reads the session once inside it: if the popup
 * refreshed first, we use its new session instead of spending the old token,
 * which would revoke the session.
 */
async function getAccessToken(): Promise<string | null> {
  const session = await readSession()
  if (!session) return null
  if (!isExpiring(session)) return session.access_token

  const doRefresh = async (): Promise<string | null> => {
    const current = await readSession()
    if (!current) return null
    if (!isExpiring(current)) return current.access_token
    return (await refresh(current))?.access_token ?? null
  }
  const locks = (globalThis.navigator as Navigator | undefined)?.locks
  if (!locks) return doRefresh()
  return locks.request(`lock:${AUTH_STORAGE_KEY}`, doRefresh)
}

let deviceIdHeader: string | null = null
/** Sent as x-device-id so server triggers can tell which device made a change. */
export function setDeviceIdHeader(id: string | null): void {
  deviceIdHeader = id
}

async function authHeaders(): Promise<Record<string, string> | null> {
  const token = await getAccessToken()
  if (!token) return null
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    ...(deviceIdHeader ? { 'x-device-id': deviceIdHeader } : {}),
  }
}

// Rows are plaintext JSON (no client-side encryption). Privacy is enforced by
// the database: row-level security scopes every row to its owner (auth.uid()).
export interface RemoteRow {
  id: string
  data: unknown
  updated_at: string
  deleted_at: string | null
  edited_at?: string | null
}

export interface UploadRow {
  id: string
  data: unknown
  deleted_at: string | null
  edited_at: string
}

export interface PullPage {
  links: RemoteRow[]
  collections: RemoteRow[]
  limit: number
  server_now: string
}

async function rpc<T>(name: string, body: unknown): Promise<T> {
  const headers = await authHeaders()
  if (!headers) throw new Error('Not signed in')
  const resp = await fetch(`${REST}/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(body) })
  if (!resp.ok) throw new Error(`${name} failed: ${resp.status} ${await resp.text()}`)
  return (await resp.json()) as T
}

/** One keyset page of both tables after the given cursors (sync_pull RPC). */
export function syncPull(cursor: PullCursor, limit: number): Promise<PullPage> {
  return rpc<PullPage>('sync_pull', { p_cursor: cursor, p_limit: limit })
}

/** LWW upsert on edited_at (sync_push RPC). Returns the server's current row
 * for every id sent, whether ours won or not. */
export function syncPush(table: 'links' | 'collections', rows: UploadRow[]): Promise<RemoteRow[]> {
  return rpc<RemoteRow[]>('sync_push', { p_table: table, p_rows: rows })
}

/**
 * Current subscription status for the signed-in user (via the get_my_subscription
 * RPC, which is scoped to auth.uid() server-side), or null if there's no active
 * row / the caller isn't signed in.
 */
export async function fetchSubscriptionStatus(): Promise<string | null> {
  const headers = await authHeaders()
  if (!headers) return null
  const resp = await fetch(`${REST}/rpc/get_my_subscription`, { method: 'POST', headers, body: '{}' })
  if (!resp.ok) return null
  const rows = (await resp.json()) as Array<{ subscription_status: string | null }>
  return rows[0]?.subscription_status ?? null
}

// ── Sync access (Pro + storage consent) ─────────────────────────────────────
// See supabase/migrations/20260924120000_pro_gated_sync.sql in the app repo.

export interface SyncAccessRow {
  entitled: boolean
  consented: boolean
  has_cloud_data: boolean
}

/** Whether this account may sync (a read). Null if signed out or unreachable. */
export async function fetchSyncAccess(): Promise<SyncAccessRow | null> {
  const headers = await authHeaders()
  if (!headers) return null
  const resp = await fetch(`${REST}/rpc/get_sync_access`, { method: 'POST', headers, body: '{}' })
  if (!resp.ok) return null
  return (await resp.json()) as SyncAccessRow
}

/** Record storage consent for the current Pro subscription. Throws if not Pro. */
export function acceptSyncConsent(noticeVersion: number): Promise<SyncAccessRow> {
  return rpc<SyncAccessRow>('accept_sync_consent', { p_notice_version: noticeVersion })
}

/** Delete everything this account has on our servers; withdraws consent. */
export function deleteMyCloudData(): Promise<{ links: number; collections: number }> {
  return rpc('delete_my_cloud_data', {})
}

/** One page of the caller's own rows (always readable, even on Free). */
export async function selectOwnRows(table: 'links' | 'collections', offset: number, limit: number): Promise<RemoteRow[]> {
  const headers = await authHeaders()
  if (!headers) throw new Error('Not signed in')
  const url = `${REST}/${table}?select=id,data,updated_at,deleted_at,edited_at&order=updated_at.asc,id.asc&offset=${offset}&limit=${limit}`
  const resp = await fetch(url, { headers })
  if (!resp.ok) throw new Error(`${table} read failed: ${resp.status} ${await resp.text()}`)
  return (await resp.json()) as RemoteRow[]
}

/** Error thrown by rpc() when the server refuses because the account may not sync. */
export function isSyncNotAllowedError(e: unknown): boolean {
  // rpc() puts the PostgREST body (which carries the SQLSTATE) in the message.
  return /42501|sync_not_allowed|row-level security/.test((e as Error)?.message ?? '')
}

/**
 * Heartbeat: upsert `{ user_id, device_id, last_synced_at: now }` into
 * `device_sync_state` (PK: user_id,device_id) so other devices — or the
 * mobile app's SyncStatus screen — can tell this device is caught up.
 * Caller is expected to treat failures as non-fatal.
 */
export async function reportDeviceSynced(
  userId: string,
  deviceId: string,
  deviceName: string,
): Promise<void> {
  const headers = await authHeaders()
  if (!headers) throw new Error('Not signed in')
  const resp = await fetch(`${REST}/device_sync_state?on_conflict=user_id,device_id`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify([{
      user_id: userId,
      device_id: deviceId,
      device_name: deviceName,
      last_synced_at: new Date().toISOString(),
    }]),
  })
  if (!resp.ok) throw new Error(`device_sync_state upsert failed: ${resp.status} ${await resp.text()}`)
}
