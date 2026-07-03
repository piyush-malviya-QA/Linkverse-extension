// Authenticated Supabase access from the MV3 service worker.
//
// The popup-only supabase-js client can't run here, so we talk to PostgREST and
// GoTrue directly over fetch (which IS available in service workers). The auth
// session that supabase-js persists in chrome.storage.local is read for the
// access token; if it's expired we refresh it via the token endpoint and write
// the new session back so the popup client stays consistent.

import { SUPABASE_URL, SUPABASE_ANON_KEY, AUTH_STORAGE_KEY } from '../../shared/supabaseConfig'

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

/** Current valid access token, refreshing if it's within 30s of expiry. Null if signed out. */
async function getAccessToken(): Promise<string | null> {
  let session = await readSession()
  if (!session) return null
  const now = Math.floor(Date.now() / 1000)
  if (session.expires_at && session.expires_at <= now + 30) {
    session = (await refresh(session)) ?? null
  }
  return session?.access_token ?? null
}

async function authHeaders(): Promise<Record<string, string> | null> {
  const token = await getAccessToken()
  if (!token) return null
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  }
}

// Rows are plaintext JSON now (no client-side encryption). Privacy is enforced
// by the database: row-level security scopes every row to its owner (auth.uid()).
export interface RemoteRow {
  id: string
  data: unknown
  updated_at: string
  deleted_at: string | null
}

export interface UploadRow {
  id: string
  user_id: string
  data: unknown
  deleted_at: string | null
}

const COLS = 'id,data,updated_at,deleted_at'

/** Delta select: rows for this user with updated_at > cursor, ascending. */
export async function selectChanges(
  table: 'links' | 'collections',
  userId: string,
  cursor: string,
  limit: number,
): Promise<RemoteRow[]> {
  const headers = await authHeaders()
  if (!headers) throw new Error('Not signed in')
  const q =
    `${REST}/${table}` +
    `?user_id=eq.${encodeURIComponent(userId)}` +
    `&updated_at=gt.${encodeURIComponent(cursor)}` +
    `&select=${COLS}&order=updated_at.asc&limit=${limit}`
  const resp = await fetch(q, { headers })
  if (!resp.ok) throw new Error(`select ${table} failed: ${resp.status} ${await resp.text()}`)
  return (await resp.json()) as RemoteRow[]
}

/** Upsert rows (PK = user_id,id) and return the server representation (incl. updated_at). */
export async function upsertRows(
  table: 'links' | 'collections',
  rows: UploadRow[],
): Promise<RemoteRow[]> {
  const headers = await authHeaders()
  if (!headers) throw new Error('Not signed in')
  const resp = await fetch(`${REST}/${table}?select=${COLS}`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify(rows),
  })
  if (!resp.ok) throw new Error(`upsert ${table} failed: ${resp.status} ${await resp.text()}`)
  return (await resp.json()) as RemoteRow[]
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
