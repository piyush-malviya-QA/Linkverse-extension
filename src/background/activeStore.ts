// Which local store the service worker reads and writes.
//
// Signed out, links live in one device-local store (`linkverse-local`): no
// account is needed and nothing leaves this browser. Signed in, each user gets
// their own store (`linkverse-u-<userId>`), so different accounts never see
// each other's links. The popup writes the signed-in user id to
// chrome.storage.local['lv_active_user'] on auth changes (and removes it on
// sign-out); this worker reads it to activate the right store before any CRUD.
//
// On sign-in, links saved while signed out are merged into the account's store
// and the local store is emptied, like mergeAnonymousIntoUser in the mobile
// app (utils/db.ts). Merged rows are queued in the account's outbox, which only
// uploads if the account is Pro and has accepted the storage notice.

import { setActiveStore, getActiveStore, openStore } from './ydoc'
import { attachOutboxObserver } from './sync/outbox'
import { runSync, refreshSubscriptionStatus } from './sync/syncEngine'
import { ensureSyncAccess } from './sync/access'

export const LEGACY_DB = 'linkverse'
export const LOCAL_DB = 'linkverse-local'
export const userDbName = (userId: string) => `linkverse-u-${userId}`

// activeKey is LOCAL_KEY for the signed-out store, else the user id.
const LOCAL_KEY = '\u0000local'
let activeKey: string | null = null
// Serialize store activations so concurrent messages (or CRUD racing a switch
// right after a worker restart) don't run the claim/merge steps twice.
let ensureChain: Promise<unknown> = Promise.resolve()

async function getStoredUserId(): Promise<string | null> {
  const { lv_active_user } = await chrome.storage.local.get('lv_active_user')
  return (lv_active_user as string | undefined) ?? null
}

/**
 * Links saved before per-user scoping existed (the legacy global `linkverse`
 * store) go to the first store activated after this shipped: the signed-in
 * user's, or the local store on a signed-out browser (and from there into the
 * account at sign-in). Runs once, guarded by chrome.storage['lv_legacy_claimed'];
 * the legacy store is then wiped so no one else gets it.
 */
async function claimLegacyIfNeeded(): Promise<void> {
  const { lv_legacy_claimed } = await chrome.storage.local.get('lv_legacy_claimed')
  if (lv_legacy_claimed) return

  const target = getActiveStore()
  const legacy = openStore(LEGACY_DB)
  await legacy.whenReady

  for (const [id, link] of legacy.links.entries()) {
    if (!target.links.has(id)) target.links.set(id, structuredClone(link))
  }
  for (const [id, col] of legacy.collections.entries()) {
    if (!target.collections.has(id)) target.collections.set(id, structuredClone(col))
  }

  // Wipe the legacy database entirely so a second account can't inherit it.
  try { await legacy.persistence.clearData() } catch { /* ignore */ }
  try { legacy.doc.destroy() } catch { /* ignore */ }
  await chrome.storage.local.set({ lv_legacy_claimed: true })
}

/**
 * Merge the signed-out store into the active (signed-in) store, then empty it.
 *
 * Runs on every sign-in; an empty local store is a no-op. Mirrors the mobile
 * app: tombstones are dropped (they never left this browser), a link whose
 * URL the account already has is skipped so it doesn't become a duplicate,
 * and ids the account already has are kept as the account's. A local
 * collection with the same name as one of the account's is folded into it
 * rather than added twice. The writes are ordinary local edits, so the outbox
 * observer queues them for upload.
 */
export async function mergeLocalIntoActive(): Promise<{ links: number; collections: number }> {
  const local = openStore(LOCAL_DB)
  await local.whenReady
  const merged = { links: 0, collections: 0 }
  try {
    const target = getActiveStore()

    const knownUrls = new Set<string>()
    for (const l of target.links.values()) {
      if (l.deletedAt) continue
      knownUrls.add(l.url)
      if (l.originalUrl) knownUrls.add(l.originalUrl)
    }
    const collectionByName = new Map<string, string>()
    for (const c of target.collections.values()) {
      if (!c.deletedAt) collectionByName.set(c.name.trim().toLowerCase(), c.id)
    }

    target.doc.transact(() => {
      // Collections first: links reference them.
      const remap = new Map<string, string>()
      for (const c of local.collections.values()) {
        if (c.deletedAt) continue
        const sameName = collectionByName.get(c.name.trim().toLowerCase())
        if (sameName && sameName !== c.id) { remap.set(c.id, sameName); continue }
        if (target.collections.has(c.id)) continue
        target.collections.set(c.id, structuredClone(c))
        merged.collections++
      }
      for (const l of local.links.values()) {
        if (l.deletedAt || target.links.has(l.id)) continue
        if (knownUrls.has(l.url) || (l.originalUrl && knownUrls.has(l.originalUrl))) continue
        const copy = structuredClone(l)
        if (copy.collectionId && remap.has(copy.collectionId)) copy.collectionId = remap.get(copy.collectionId)
        target.links.set(copy.id, copy)
        knownUrls.add(copy.url)
        if (copy.originalUrl) knownUrls.add(copy.originalUrl)
        merged.links++
      }
    })
  } catch (err) {
    // Leave the local store intact so the next activation retries.
    try { local.persistence.destroy() } catch { /* ignore */ }
    try { local.doc.destroy() } catch { /* ignore */ }
    throw err
  }

  // Only empty the local store once its links are in the account.
  try { await local.persistence.clearData() } catch { /* ignore */ }
  try { local.doc.destroy() } catch { /* ignore */ }
  return merged
}

/**
 * Activate the store for the given user, or the stored one when omitted; null
 * (or no stored user) activates the signed-out local store. The first time a
 * store is activated in this worker it runs the one-time legacy claim and, for
 * a signed-in user, the local-store merge. Resolves to the active user id
 * (null when signed out); rejects if the store couldn't be activated.
 */
export function ensureStore(explicitUserId?: string | null): Promise<string | null> {
  const run = ensureChain.catch(() => {}).then(async () => {
    const userId = explicitUserId !== undefined ? explicitUserId : await getStoredUserId()
    const key = userId ?? LOCAL_KEY
    if (activeKey === key) return userId

    activeKey = null
    await setActiveStore(userId ? userDbName(userId) : LOCAL_DB)
    if (userId) {
      // Capture local edits from here on: the store has loaded from IndexedDB
      // (so its initial contents aren't mistaken for edits), and the legacy
      // claim and local merge below must be queued for upload like any other
      // local write. Starter collections are seeded by the sync engine after
      // the first pull. The signed-out store has no outbox: it never syncs.
      attachOutboxObserver(getActiveStore(), userId)
    }
    await claimLegacyIfNeeded()
    if (userId) {
      await mergeLocalIntoActive().catch((err) => {
        console.warn('[Linkverse SW] merging signed-out links failed:', err)
      })
    }
    // Mark active only after claim/merge ran, so a failure retries cleanly.
    activeKey = key
    return userId
  })
  ensureChain = run
  return run
}

/** The signed-in user whose store is active, or null when signed out. */
export async function activeUser(): Promise<string | null> {
  return ensureStore().catch(() => null)
}

/**
 * Activate the stored user's store and run one sync cycle. Signed out, nothing
 * is sent: there is no account to sync. Signed in, runSync does nothing unless
 * the account is Pro and has accepted the storage notice. `accessMaxAgeMs`
 * re-checks that first when the cached answer is older.
 */
export async function syncActiveUser(accessMaxAgeMs?: number): Promise<{ ok: boolean; reason?: string }> {
  const userId = await activeUser()
  if (!userId) return { ok: false, reason: 'not-signed-in' }
  refreshSubscriptionStatus().catch(() => {})
  if (accessMaxAgeMs !== undefined) await ensureSyncAccess(userId, accessMaxAgeMs)
  return runSync(userId)
}
