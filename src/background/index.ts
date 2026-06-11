import { saveLink, listLinks, deleteLink, updateLink, listCollections, createCollection, ensureDefaultCollections } from './db'
import { installUnfurlRules } from './unfurlPolicy'
import { extractMetaFromDom, DomMetadata } from './domExtractor'
import { analyzeActiveTab, analyzeRemoteUrl } from './analyze'
import type { SWMessage, SWResponse } from '../shared/messages'
import { initSyncProvider, getSyncProvider } from './sync/wsSyncProvider'
import { getOrCreatePairingInfo, buildQrPayload } from './sync/pairingInfo'

// ── Boot ─────────────────────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(async () => {
  await installUnfurlRules()
  await ensureDefaultCollections()
  chrome.contextMenus.create({
    id: 'save-link',
    title: 'Save to Linkverse',
    contexts: ['link'],
  })
})

// Also ensure defaults on every SW restart (in case onInstalled missed it)
ensureDefaultCollections().catch(console.error)

// Re-install DNR rules on every SW restart (rules are dynamic, not persistent across restarts)
installUnfurlRules().catch(console.error)

// Sync initialization
const SYNC_ALARM_NAME = 'linkverse-sync'
const SYNC_ALARM_PERIOD_MINUTES = 5

// Trigger 1: SW startup sync
initSyncProvider().then(provider => {
  if (provider) provider.performOneShot().catch(console.error)
}).catch(console.error)

// Register periodic sync alarm
chrome.alarms.get(SYNC_ALARM_NAME, (alarm) => {
  if (!alarm) {
    chrome.alarms.create(SYNC_ALARM_NAME, { periodInMinutes: SYNC_ALARM_PERIOD_MINUTES })
  }
})

// Trigger 3: chrome.alarms periodic sync
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== SYNC_ALARM_NAME) return
  initSyncProvider().then(provider => {
    if (provider) provider.performOneShot().catch(console.error)
  }).catch(console.error)
})

// ── Message handler (popup ↔ SW) ─────────────────────────────────────────────

chrome.runtime.onMessage.addListener(
  (message: SWMessage, _sender, sendResponse: (r: SWResponse) => void) => {
    handleMessage(message).then(sendResponse).catch((err) => {
      sendResponse({ type: 'ERROR', message: String(err) })
    })
    return true  // keeps the message channel open for async response
  }
)

async function handleMessage(message: SWMessage): Promise<SWResponse> {
  switch (message.type) {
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

    case 'LIST_COLLECTIONS': {
      const cols = await listCollections()
      return { type: 'COLLECTIONS_RESULT', collections: cols }
    }

    case 'LIST_LINKS': {
      const provider = getSyncProvider()
      if (provider && (!provider.lastSyncAt || Date.now() - provider.lastSyncAt > 30_000)) {
        await Promise.race([
          provider.performOneShot(),
          new Promise(r => setTimeout(r, 5_000)),
        ]).catch(console.error)
      }
      const l = await listLinks()
      return { type: 'LINKS_RESULT', links: l }
    }

    case 'DELETE_LINK': {
      const deleted = await deleteLink(message.id)
      return { type: 'DELETE_RESULT', success: deleted }
    }

    case 'UPDATE_LINK': {
      const updated = await updateLink(message.id, {
        tags: message.tags,
        collectionId: message.collectionId,
      })
      return { type: 'UPDATE_RESULT', link: updated }
    }

    case 'CREATE_COLLECTION': {
      const collection = await createCollection(message.name)
      return { type: 'COLLECTION_CREATED', collection }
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

    case 'GET_SYNC_STATUS': {
      const stored = await chrome.storage.local.get(['linkverse_secret'])
      const paired = !!stored.linkverse_secret
      const provider = getSyncProvider()
      return {
        type: 'SYNC_STATUS',
        status: !paired ? 'not_configured' : (provider?.status ?? 'disconnected'),
        lastSyncAt: provider?.lastSyncAt ?? null,
        paired,
      }
    }

    case 'PAIR_DEVICE': {
      try {
        await chrome.storage.local.set({
          linkverse_secret: message.secret,
          linkverse_ws_url: message.wsUrl,
        })
        const provider = await initSyncProvider()
        if (provider) {
          provider.connect()
          await provider.performOneShot().catch(console.error)
        }
        return { type: 'PAIR_RESULT', success: true }
      } catch (err) {
        return { type: 'PAIR_RESULT', success: false, error: String(err) }
      }
    }

    case 'UNPAIR_DEVICE': {
      getSyncProvider()?.disconnect()
      await chrome.storage.local.remove(['linkverse_secret', 'linkverse_ws_url'])
      return { type: 'PAIR_RESULT', success: true }
    }

    case 'GET_PAIRING_INFO': {
      try {
        const info = await getOrCreatePairingInfo()
        if (info.created) {
          // A fresh secret was just persisted — start syncing with it,
          // mirroring what PAIR_DEVICE does after storing a secret.
          const provider = await initSyncProvider()
          if (provider) {
            provider.connect()
            provider.performOneShot().catch(console.error)
          }
        }
        return { type: 'PAIRING_INFO', qrPayload: buildQrPayload(info), created: info.created }
      } catch (err) {
        return { type: 'ERROR', message: String(err) }
      }
    }

    default:
      return { type: 'ERROR', message: 'Unknown message type' }
  }
}

// ── Context menu (Path B: right-click a link target) ─────────────────────────

chrome.contextMenus.onClicked.addListener(async (info) => {
  if (info.menuItemId !== 'save-link' || !info.linkUrl) return

  try {
    const result = await analyzeRemoteUrl(info.linkUrl)

    // Store as pending save so the popup can show the save modal
    await chrome.storage.local.set({
      pendingSave: {
        result,
        tags: [],
        collectionId: null,
      },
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
