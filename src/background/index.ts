import { installUnfurlRules } from './unfurlPolicy'
import { extractMetaFromDom, DomMetadata } from './domExtractor'
import { analyzeActiveTab, analyzeRemoteUrl } from './analyze'
import {
  saveLink, listLinks, deleteLink, updateLink, patchLink,
  bulkPatchLinks, bulkDeleteLinks, restoreLinks, lookupUrl, importLinks,
  listCollections, createCollection, reorderCollections, setCollectionColor,
  renameCollection, deleteCollection, renameTag, deleteTag,
} from './db'
import type { AnalysisResult } from './analyze'
import type { Link } from '../types/interfaces'
import { BRAND_VIOLET } from '../styles/tokens'
import { setActiveStore, getActiveStore, openStore } from './ydoc'
import { attachOutboxObserver } from './sync/outbox'
import {
  runSync, getRetryDelayMs, refreshSubscriptionNow, refreshSubscriptionStatus,
  enableSync, downloadAndDeleteCloudCopy,
} from './sync/syncEngine'
import { ensureSyncAccess } from './sync/access'
import { refreshLinkImage, refreshExpiringImages } from './refreshImage'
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
  'FIND_LINK_BY_URL', 'PATCH_LINK', 'BULK_PATCH_LINKS', 'BULK_DELETE_LINKS', 'RESTORE_LINKS',
  'REORDER_COLLECTIONS', 'SET_COLLECTION_COLOR', 'IMPORT_LINKS', 'REFRESH_LINK_IMAGE',
])

// Messages that mutate the local store and enqueue outbox entries. After these
// we kick an immediate syncActiveUser() so the change is pushed to Supabase
// right away (Pro with storage consent only — on Free runSync is a no-op and
// nothing leaves this browser) — cross-device recipients (the mobile app's Realtime channel) get
// it within ~1s instead of waiting up to 10 minutes for the alarm/popup cycle.
const MUTATING_TYPES = new Set<SWMessage['type']>([
  'SAVE_LINK', 'DELETE_LINK', 'UPDATE_LINK',
  'CREATE_COLLECTION', 'RENAME_COLLECTION', 'DELETE_COLLECTION',
  'RENAME_TAG', 'DELETE_TAG',
  'PATCH_LINK', 'BULK_PATCH_LINKS', 'BULK_DELETE_LINKS', 'RESTORE_LINKS',
  'REORDER_COLLECTIONS', 'SET_COLLECTION_COLOR', 'IMPORT_LINKS', 'REFRESH_LINK_IMAGE',
])

// Messages whose effect can change whether the active tab is saved.
const BADGE_TYPES = new Set<SWMessage['type']>([
  'SAVE_LINK', 'DELETE_LINK', 'BULK_DELETE_LINKS', 'RESTORE_LINKS', 'IMPORT_LINKS', 'SYNC_NOW',
  'ENABLE_SYNC', 'DELETE_CLOUD_COPY',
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

/**
 * Activate the stored user's store (if any) and run one sync cycle. runSync
 * does nothing unless the account is Pro and has accepted the storage notice.
 * `accessMaxAgeMs` re-checks that first when the cached answer is older.
 */
async function syncActiveUser(accessMaxAgeMs?: number): Promise<{ ok: boolean; reason?: string }> {
  const userId = await activeUser()
  if (!userId) return { ok: false, reason: 'not-signed-in' }
  refreshSubscriptionStatus().catch(() => {})
  if (accessMaxAgeMs !== undefined) await ensureSyncAccess(userId, accessMaxAgeMs)
  return runSync(userId)
}

async function activeUser(): Promise<string | null> {
  const ready = await ensureUserStore()
  return ready ? activeUserId : null
}

// ── Boot ─────────────────────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'save-link',
      title: 'Save link to Linkverse',
      contexts: ['link'],
    })
    chrome.contextMenus.create({
      id: 'save-page',
      title: 'Save page to Linkverse',
      contexts: ['page'],
    })
  })
})

// Runs on every worker start, which includes install and update, so
// onInstalled doesn't repeat it.
installUnfurlRules().catch(console.error)

// ── Sync wake triggers ───────────────────────────────────────────────────────
// MV3 service workers are ephemeral, so we can't hold a live Realtime socket.
// Instead we sync via REST at wake points (each a no-op on Free): worker startup, the popup opening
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

// Re-scrape saved previews whose signed CDN URL (Instagram/fbcdn, S3, ...) has
// expired or is about to, then push the fresh URLs like any local edit.
// Created only if missing: re-creating it on every worker wake would keep
// resetting the 12h period and fire it a minute after each restart.
const IMAGE_REFRESH_ALARM = 'lv-image-refresh'
chrome.alarms.get(IMAGE_REFRESH_ALARM).then((existing) => {
  if (!existing) chrome.alarms.create(IMAGE_REFRESH_ALARM, { delayInMinutes: 1, periodInMinutes: 12 * 60 })
}).catch(() => {})
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== IMAGE_REFRESH_ALARM) return
  ensureUserStore()
    .then(async (ok) => {
      if (!ok) return
      if (await refreshExpiringImages() > 0) await syncActiveUser()
    })
    .catch(() => {})
})

// ── Message routing ──────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handleSwMessage(message as SWMessage)
    .then((response) => {
      sendResponse(response)
      const type = (message as SWMessage).type
      if (MUTATING_TYPES.has(type)) {
        syncActiveUser().catch(() => {})
      }
      if (BADGE_TYPES.has(type)) refreshActiveBadge().catch(() => {})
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
    // Popup open / manual sync / checkout finished: re-check Pro and consent
    // if the cached answer is more than a minute old.
    const result = await syncActiveUser(60_000)
    return { type: 'SYNC_DONE', ok: result.ok, reason: result.reason }
  }

  if (message.type === 'ENABLE_SYNC') {
    const userId = await activeUser()
    if (!userId) return { type: 'ERROR', message: 'Not signed in' }
    try {
      const result = await enableSync(userId)
      return { type: 'SYNC_DONE', ok: result.ok, reason: result.reason }
    } catch (err) {
      return { type: 'ERROR', message: String(err) }
    }
  }

  if (message.type === 'DELETE_CLOUD_COPY') {
    const userId = await activeUser()
    if (!userId) return { type: 'ERROR', message: 'Not signed in' }
    try {
      const deleted = await downloadAndDeleteCloudCopy(userId)
      return { type: 'CLOUD_COPY_DELETED', links: deleted.links, collections: deleted.collections }
    } catch (err) {
      return { type: 'ERROR', message: String(err) }
    }
  }

  if (USER_DATA_TYPES.has(message.type)) {
    const ready = await ensureUserStore()
    if (!ready) return { type: 'ERROR', message: 'Not signed in' }
  }

  switch (message.type) {
    case 'SAVE_LINK': {
      try {
        return await saveAnalysis(message.result, message.tags, message.collectionId)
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

    case 'FIND_LINK_BY_URL':
      return { type: 'LINK_LOOKUP', link: await lookupUrl(message.url) }

    case 'PATCH_LINK':
      return { type: 'UPDATE_RESULT', link: await patchLink(message.id, message.patch) }

    case 'BULK_PATCH_LINKS':
      return { type: 'LINKS_UPDATED', links: await bulkPatchLinks(message.ids, message.patch) }

    case 'BULK_DELETE_LINKS':
      return { type: 'COUNT', count: await bulkDeleteLinks(message.ids) }

    case 'RESTORE_LINKS':
      return { type: 'LINKS_UPDATED', links: await restoreLinks(message.ids) }

    case 'REORDER_COLLECTIONS':
      return { type: 'COLLECTIONS_RESULT', collections: await reorderCollections(message.ids) }

    case 'SET_COLLECTION_COLOR':
      return { type: 'COLLECTION_UPDATED', collection: await setCollectionColor(message.id, message.color) }

    case 'IMPORT_LINKS':
      return { type: 'COUNT', count: await importLinks(message.links) }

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
        const result = await analyzeTab(message.tabId, message.tabUrl, message.tabTitle)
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

    case 'REFRESH_LINK_IMAGE': {
      const link = (await listLinks()).find((l) => l.id === message.id)
      if (!link) return { type: 'IMAGE_REFRESHED', image: null }
      return { type: 'IMAGE_REFRESHED', image: await refreshLinkImage(link) }
    }

    default:
      return { type: 'ERROR', message: 'Unknown message type' }
  }
}

// ── Shared save helpers ──────────────────────────────────────────────────────

/** Analyze an open tab: read its live DOM (path A), else fetch remotely (path B,
 * for PDFs, chrome:// pages and anything scripting can't reach). */
async function analyzeTab(tabId: number, tabUrl: string, tabTitle: string): Promise<AnalysisResult> {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: extractMetaFromDom,
  }).catch(() => null)

  const domMetaResult = results?.[0]
  if (domMetaResult?.result) {
    return analyzeActiveTab(domMetaResult.result as DomMetadata, tabUrl)
  }
  const result = await analyzeRemoteUrl(tabUrl)
  if (result.title === 'Link' && tabTitle) result.title = tabTitle
  return result
}

async function saveAnalysis(
  result: AnalysisResult,
  tags: string[],
  collectionId: string | null,
): Promise<SWResponse> {
  const link: Link = {
    id: crypto.randomUUID(),
    url: result.resolvedUrl || result.cleanedUrl,
    originalUrl: result.isShortened ? result.originalUrl : undefined,
    title: result.title,
    description: result.description,
    domain: result.domain,
    platform: result.platform,
    image: result.image,
    imageExpiresAt: result.imageExpiresAt,
    favicon: result.favicon,
    author: result.author,
    status: result.status,
    errorDetail: result.errorDetail,
    tags,
    collectionId: collectionId ?? undefined,
    createdAt: new Date().toISOString(),
    state: 'unread',
  }
  const saved = await saveLink(link, tags)
  const isDuplicate = saved.id !== link.id
  return { type: 'SAVE_RESULT', saved: !isDuplicate, duplicate: isDuplicate, link: saved }
}

/** User preferences the worker needs (written by the popup's Settings). */
async function getPrefs(): Promise<{ defaultCollectionId?: string | null }> {
  const { lv_prefs } = await chrome.storage.local.get('lv_prefs')
  return (lv_prefs as { defaultCollectionId?: string | null } | undefined) ?? {}
}

function isSaveableUrl(url: string | undefined): url is string {
  return !!url && /^https?:\/\//i.test(url)
}

// ── Toolbar badge: ✓ when the active tab is already in the library ──────────

// Reading tab URLs needs the optional "tabs" permission, which the user grants
// from Settings ("Mark saved pages"). Without it tab.url is undefined and the
// badge simply stays blank.
chrome.action.setBadgeBackgroundColor({ color: BRAND_VIOLET }).catch(() => {})
chrome.action.setBadgeTextColor({ color: '#FFFFFF' }).catch(() => {})

async function refreshBadge(tabId: number, url: string | undefined): Promise<void> {
  if (!isSaveableUrl(url) || !(await ensureUserStore())) {
    await chrome.action.setBadgeText({ tabId, text: '' })
    return
  }
  const saved = await lookupUrl(url)
  await chrome.action.setBadgeText({ tabId, text: saved ? '✓' : '' })
  await chrome.action.setTitle({ tabId, title: saved ? 'Saved in Linkverse' : 'Save to Linkverse' })
}

async function refreshActiveBadge(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
  if (tab?.id) await refreshBadge(tab.id, tab.url)
}

chrome.tabs.onActivated.addListener(({ tabId }) => {
  chrome.tabs.get(tabId).then((tab) => refreshBadge(tabId, tab.url)).catch(() => {})
})
chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.status === 'complete' || info.url) refreshBadge(tabId, tab.url).catch(() => {})
})

/** Flash a short badge message on a tab, then settle back to the saved state. */
async function flashBadge(tabId: number, text: string, url?: string): Promise<void> {
  await chrome.action.setBadgeText({ tabId, text })
  setTimeout(() => { refreshBadge(tabId, url).catch(() => {}) }, 1800)
}

// ── Quick save (keyboard command, no popup) ─────────────────────────────────

chrome.commands.onCommand.addListener(async (command, commandTab) => {
  if (command !== 'quick-save') return
  const tab = commandTab ?? (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]
  if (!tab?.id) return
  if (!isSaveableUrl(tab.url) || !(await ensureUserStore())) {
    await flashBadge(tab.id, '!', tab.url)
    return
  }
  try {
    const result = await analyzeTab(tab.id, tab.url, tab.title ?? '')
    const { defaultCollectionId } = await getPrefs()
    const resp = await saveAnalysis(result, [], defaultCollectionId ?? null)
    await flashBadge(tab.id, resp.type === 'SAVE_RESULT' && resp.duplicate ? '=' : '+', tab.url)
    syncActiveUser().catch(() => {})
  } catch (err) {
    console.error('[Linkverse SW] quick save failed:', err)
    await flashBadge(tab.id, '!', tab.url)
  }
})

// ── Context menus (right-click a link, or the page itself) ───────────────────

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  let result: AnalysisResult
  try {
    if (info.menuItemId === 'save-link' && info.linkUrl) {
      result = await analyzeRemoteUrl(info.linkUrl)
    } else if (info.menuItemId === 'save-page' && tab?.id && isSaveableUrl(tab.url)) {
      result = await analyzeTab(tab.id, tab.url, tab.title ?? '')
    } else {
      return
    }

    const { defaultCollectionId } = await getPrefs()
    // Stored as a pending save; the popup opens straight onto it.
    await chrome.storage.local.set({
      pendingSave: { result, tags: [], collectionId: defaultCollectionId ?? null },
    })

    // Open popup automatically (requires Chrome 127+; falls back to badge)
    try {
      const w = await chrome.windows.getLastFocused()
      await chrome.action.openPopup({ windowId: w.id })
    } catch {
      chrome.action.setBadgeText({ text: '1' })
    }
  } catch (err) {
    console.error('[Linkverse SW] context menu save failed:', err)
  }
})
