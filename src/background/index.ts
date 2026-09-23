import { installUnfurlRules } from './unfurlPolicy'
import { extractMetaFromDom, DomMetadata } from './domExtractor'
import { analyzeActiveTab, analyzeRemoteUrl } from './analyze'
import {
  saveLink, listLinks, deleteLink, updateLink,
  listCollections, createCollection,
  renameCollection, deleteCollection, renameTag, deleteTag,
} from './db'
import { setActiveStore, getActiveStore, openStore } from './ydoc'
import { attachOutboxObserver } from './sync/outbox'
import { runSync, getRetryDelayMs, refreshSubscriptionNow } from './sync/syncEngine'
import type { SWMessage, SWResponse } from '../shared/messages'

// The per-user Y.Doc stores (src/background/ydoc.ts + db.ts) live directly in
// the service worker. y-indexeddb flushes to IndexedDB, so the data survives
// worker restarts. This worker handles all data CRUD plus the things that need
// worker-only Chrome APIs (scripting, the context menu, the unfurl DNR rules).
//
// Data is scoped per signed-in user: each user gets their own IndexedDB store
// (`linkverse-u-<userId>`). The popup writes the active user id to
// chrome.storage.local['lv_active_user'] on auth changes; this worker reads it
// to activate the right store before any CRUD, so different accounts never see
// each other's links.

const LEGACY_DB = 'linkverse'
const userDbName = (userId: string) => `linkverse-u-${userId}`

// Message types that read/write per-user data and therefore require an active
// user store. (ANALYZE_TAB / FETCH_IMAGE don't touch the store.)
const USER_DATA_TYPES = new Set<SWMessage['type']>([
  'SAVE_LINK', 'LIST_LINKS', 'LIST_COLLECTIONS', 'DELETE_LINK', 'UPDATE_LINK',
  'CREATE_COLLECTION', 'RENAME_COLLECTION', 'DELETE_COLLECTION', 'RENAME_TAG', 'DELETE_TAG',
])

// Messages that mutate the local store and enqueue outbox entries. After these
// we kick an immediate syncActiveUser() so the change is pushed to Supabase
// right away — cross-device recipients (the mobile app's Realtime channel) get
// it within ~1s instead of waiting up to 10 minutes for the alarm/popup cycle.
const MUTATING_TYPES = new Set<SWMessage['type']>([
  'SAVE_LINK', 'DELETE_LINK', 'UPDATE_LINK',
  'CREATE_COLLECTION', 'RENAME_COLLECTION', 'DELETE_COLLECTION',
  'RENAME_TAG', 'DELETE_TAG',
])

let activeUserId: string | null = null
// Serialize store activations so concurrent messages (or CRUD racing a switch
// right after a worker restart) don't run the claim/seed steps twice.
let ensureChain: Promise<boolean> = Promise.resolve(false)

async function getStoredUserId(): Promise<string | null> {
  const { lv_active_user } = await chrome.storage.local.get('lv_active_user')
  return (lv_active_user as string | undefined) ?? null
}

/**
 * The first user to authenticate after this feature shipped inherits all links
 * saved before per-user scoping existed (the legacy global `linkverse` store).
 * Runs once, guarded by chrome.storage['lv_legacy_claimed']; the legacy store is
 * copied into the now-active user store and then wiped so no one else gets it.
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
 * Activate the store for the given (or stored) user, running the one-time legacy
 * claim and default-collection seeding the first time each user store is opened.
 * Returns false when there is no signed-in user.
 */
function ensureUserStore(explicitUserId?: string): Promise<boolean> {
  ensureChain = ensureChain.catch(() => false).then(async () => {
    const userId = explicitUserId ?? await getStoredUserId()
    if (!userId) return false
    if (activeUserId === userId) return true

    await setActiveStore(userDbName(userId))
    // Capture local edits from here on: the store has loaded from IndexedDB
    // (so its initial contents aren't mistaken for edits), and the legacy
    // claim below must be queued for upload like any other local write.
    // Starter collections are seeded by the sync engine after the first pull.
    attachOutboxObserver(getActiveStore(), userId)
    await claimLegacyIfNeeded()
    // Mark active only after claim/seed succeed, so a failure retries cleanly.
    activeUserId = userId
    return true
  })
  return ensureChain
}

/** Activate the stored user's store (if any) and run one sync cycle. */
async function syncActiveUser(): Promise<{ ok: boolean; reason?: string }> {
  const ready = await ensureUserStore()
  if (!ready) return { ok: false, reason: 'not-signed-in' }
  const userId = activeUserId
  if (!userId) return { ok: false, reason: 'not-signed-in' }
  return runSync(userId)
}

// ── Boot ─────────────────────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(async () => {
  await installUnfurlRules()
  chrome.contextMenus.create({
    id: 'save-link',
    title: 'Save to Linkverse',
    contexts: ['link'],
  })
})

// Re-establish on every worker restart. (Default collections are now seeded
// per-user inside ensureUserStore, not globally.)
installUnfurlRules().catch(console.error)

// ── Sync wake triggers ───────────────────────────────────────────────────────
// MV3 service workers are ephemeral, so we can't hold a live Realtime socket.
// Instead we sync via REST at wake points: worker startup, the popup opening
// (SET_ACTIVE_USER / SYNC_NOW messages), and a periodic alarm.

const SYNC_ALARM = 'lv-sync'

// Worker (re)start: sync the stored user if signed in.
syncActiveUser().catch(() => {})

// Background catch-up for changes made on other devices. Local edits push
// immediately (MUTATING_TYPES below) and the open popup syncs on its own
// Realtime channel, so this only bounds staleness for a closed popup. After
// failures it also honours the sync backoff.
const SYNC_PERIOD_MINUTES = 5
let lastTimerSyncAt = 0
chrome.alarms.create(SYNC_ALARM, { periodInMinutes: SYNC_PERIOD_MINUTES })
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== SYNC_ALARM) return
  if (Date.now() - lastTimerSyncAt < getRetryDelayMs()) return
  lastTimerSyncAt = Date.now()
  syncActiveUser().catch(() => {})
})

// ── Message routing ──────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleSwMessage(message as SWMessage)
    .then((response) => {
      sendResponse(response)
      if (MUTATING_TYPES.has((message as SWMessage).type)) {
        syncActiveUser().catch(() => {})
      }
    })
    .catch((err) => sendResponse({ type: 'ERROR', message: String(err) }))
  return true // async response
})

async function handleSwMessage(message: SWMessage): Promise<SWResponse> {
  if (message.type === 'SET_ACTIVE_USER') {
    await ensureUserStore(message.userId)
    // The popup follows this with SYNC_NOW, so no sync here. Refresh the
    // cached plan status (rate-limited inside refreshSubscriptionNow).
    refreshSubscriptionNow().catch(() => {})
    return { type: 'ACTIVE_USER_SET' }
  }

  if (message.type === 'SYNC_NOW') {
    const result = await syncActiveUser()
    return { type: 'SYNC_DONE', ok: result.ok, reason: result.reason }
  }

  if (USER_DATA_TYPES.has(message.type)) {
    const ready = await ensureUserStore()
    if (!ready) return { type: 'ERROR', message: 'Not signed in' }
  }

  switch (message.type) {
    case 'SAVE_LINK': {
      try {
        const { result, tags, collectionId } = message
        const link = {
          id: crypto.randomUUID(),
          url: result.resolvedUrl || result.cleanedUrl,
          originalUrl: result.isShortened ? result.originalUrl : undefined,
          title: result.title,
          description: result.description,
          domain: result.domain,
          platform: result.platform,
          image: result.image,
          favicon: result.favicon,
          author: result.author,
          status: result.status,
          errorDetail: result.errorDetail,
          tags,
          collectionId: collectionId ?? undefined,
          createdAt: new Date().toISOString(),
          state: 'unread' as const,
        }
        const saved = await saveLink(link, tags)
        const isDuplicate = saved.id !== link.id
        return { type: 'SAVE_RESULT', saved: !isDuplicate, duplicate: isDuplicate, link: saved }
      } catch (err) {
        return { type: 'ERROR', message: String(err) }
      }
    }

    case 'LIST_COLLECTIONS':
      return { type: 'COLLECTIONS_RESULT', collections: await listCollections() }

    case 'LIST_LINKS':
      return { type: 'LINKS_RESULT', links: await listLinks() }

    case 'DELETE_LINK':
      return { type: 'DELETE_RESULT', success: await deleteLink(message.id) }

    case 'UPDATE_LINK':
      return {
        type: 'UPDATE_RESULT',
        link: await updateLink(message.id, { tags: message.tags, collectionId: message.collectionId }),
      }

    case 'CREATE_COLLECTION':
      return { type: 'COLLECTION_CREATED', collection: await createCollection(message.name) }

    case 'RENAME_COLLECTION':
      return { type: 'COLLECTION_UPDATED', collection: await renameCollection(message.id, message.name) }

    case 'DELETE_COLLECTION':
      return { type: 'COLLECTION_DELETED', success: await deleteCollection(message.id) }

    case 'RENAME_TAG':
      return { type: 'TAG_UPDATED', affected: await renameTag(message.oldName, message.newName) }

    case 'DELETE_TAG':
      return { type: 'TAG_UPDATED', affected: await deleteTag(message.name) }

    case 'ANALYZE_TAB': {
      try {
        // Path A: inject content script to read live DOM
        const results = await chrome.scripting.executeScript({
          target: { tabId: message.tabId },
          func: extractMetaFromDom,
        }).catch(() => null)

        const domMetaResult = results?.[0]
        if (domMetaResult?.result) {
          const result = await analyzeActiveTab(domMetaResult.result as DomMetadata, message.tabUrl)
          return { type: 'ANALYSIS_RESULT', result }
        }

        // Fallback to Path B if executeScript failed (PDF, chrome://, etc.)
        const result = await analyzeRemoteUrl(message.tabUrl)
        if (result.title === 'Link' && message.tabTitle) result.title = message.tabTitle
        return { type: 'ANALYSIS_RESULT', result }
      } catch (err) {
        return { type: 'ERROR', message: String(err) }
      }
    }

    case 'FETCH_IMAGE': {
      try {
        const resp = await fetch(message.url, { mode: 'no-cors' })
        const blob = await resp.blob()
        const reader = new FileReader()
        const dataUrl = await new Promise<string>((resolve) => {
          reader.onloadend = () => resolve(reader.result as string)
          reader.readAsDataURL(blob)
        })
        return { type: 'IMAGE_DATA', dataUrl }
      } catch {
        return { type: 'IMAGE_DATA', dataUrl: null }
      }
    }

    default:
      return { type: 'ERROR', message: 'Unknown message type' }
  }
}

// ── Context menu (right-click a link target) ─────────────────────────────────

chrome.contextMenus.onClicked.addListener(async (info) => {
  if (info.menuItemId !== 'save-link' || !info.linkUrl) return

  try {
    const result = await analyzeRemoteUrl(info.linkUrl)

    // Store as pending save so the popup can show the save modal
    await chrome.storage.local.set({
      pendingSave: { result, tags: [], collectionId: null },
    })

    // Open popup automatically (requires Chrome 127+; falls back to badge)
    try {
      const w = await chrome.windows.getLastFocused()
      await chrome.action.openPopup({ windowId: w.id })
    } catch {
      chrome.action.setBadgeText({ text: '1' })
      chrome.action.setBadgeBackgroundColor({ color: '#6366F1' })
    }
  } catch (err) {
    console.error('[Linkverse SW] context menu save failed:', err)
  }
})
