import * as Y from 'yjs'
import { ydoc } from '../ydoc'
import { encrypt, decrypt } from './crypto'
import { serializeEnvelope, parseServerMessage, type Envelope, type WelcomeMessage } from './protocol'

const RECONNECT_BASE_MS = 1_000
const RECONNECT_MAX_MS = 60_000
const SYNC_ORIGIN = 'remote-ws'

export type SyncStatus = 'disconnected' | 'connecting' | 'syncing' | 'synced'

export interface WsSyncProvider {
  connect(): void
  disconnect(): void
  performOneShot(): Promise<void>
  status: SyncStatus
  lastSyncAt: number | null
  onStatusChange: ((status: SyncStatus) => void) | null
  sent: string[]
}

export function createWsSyncProvider(params: {
  wsUrl: string
  roomId: string
  encKey: CryptoKey
  doc?: Y.Doc
}): WsSyncProvider {
  const doc = params.doc ?? ydoc
  let ws: WebSocket | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let reconnectDelay = RECONNECT_BASE_MS
  let stopped = false

  const provider: WsSyncProvider = {
    status: 'disconnected',
    lastSyncAt: null,
    onStatusChange: null,
    sent: [],
    connect,
    disconnect,
    performOneShot,
  }

  function setStatus(s: SyncStatus) {
    provider.status = s
    provider.onStatusChange?.(s)
  }

  function scheduleReconnect() {
    if (stopped) return
    reconnectTimer = setTimeout(() => connect(), reconnectDelay)
    reconnectDelay = Math.min(reconnectDelay * 2, RECONNECT_MAX_MS)
  }

  async function sendEnvelope(type: Envelope['type'], yData: Uint8Array, seq?: number) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return
    const payload = await encrypt(yData, params.encKey)
    const env: Envelope = { protocolVersion: 1, type, roomId: params.roomId, payload, seq }
    const serialized = serializeEnvelope(env)
    provider.sent.push(serialized)
    ws.send(serialized)
  }

  function onDocUpdate(update: Uint8Array, origin: unknown) {
    if (origin === SYNC_ORIGIN) return
    if (ws?.readyState === WebSocket.OPEN) {
      sendEnvelope('update', update).catch(console.error)
    }
  }

  function setupHandlers() {
    if (!ws) return

    ws.onopen = () => {
      reconnectDelay = RECONNECT_BASE_MS
      setStatus('syncing')
      doc.on('update', onDocUpdate)
    }

    ws.onmessage = async (event: MessageEvent) => {
      try {
        const msg = parseServerMessage(event.data)
        if (msg.type === 'welcome') {
          const welcome = msg as WelcomeMessage
          const stateVector = Y.encodeStateVector(doc)
          await sendEnvelope('sync_step_1', stateVector)
          if (welcome.needsSnapshot) {
            const snapshot = Y.encodeStateAsUpdate(doc)
            await sendEnvelope('snapshot', snapshot, welcome.seq)
          }
          return
        }
        if (msg.type === 'ack' || msg.type === 'error') return
        const env = msg as Envelope
        if (env.type === 'sync_step_1') {
          const theirVector = await decrypt(env.payload, params.encKey)
          const diff = Y.encodeStateAsUpdate(doc, theirVector)
          await sendEnvelope('sync_step_2', diff)
          return
        }
        if (env.type === 'sync_step_2' || env.type === 'update' || env.type === 'snapshot') {
          const update = await decrypt(env.payload, params.encKey)
          Y.applyUpdate(doc, update, SYNC_ORIGIN)
          provider.lastSyncAt = Date.now()
          setStatus('synced')
        }
      } catch (err) {
        console.warn('[WsSyncProvider] Message error:', err)
      }
    }

    ws.onclose = () => {
      doc.off('update', onDocUpdate)
      if (!stopped) {
        setStatus('disconnected')
        scheduleReconnect()
      }
    }

    ws.onerror = (err) => console.warn('[WsSyncProvider] Error:', err)
  }

  function connect() {
    if (stopped || (ws && ws.readyState === WebSocket.OPEN)) return
    setStatus('connecting')
    ws = new WebSocket(`${params.wsUrl}/sync/${params.roomId}`)
    setupHandlers()
  }

  function disconnect() {
    stopped = true
    if (reconnectTimer) clearTimeout(reconnectTimer)
    doc.off('update', onDocUpdate)
    ws?.close()
    ws = null
    setStatus('disconnected')
  }

  async function performOneShot(): Promise<void> {
    return new Promise((resolve) => {
      stopped = false
      const tempWs = new WebSocket(`${params.wsUrl}/sync/${params.roomId}`)

      const timeout = setTimeout(() => {
        tempWs.close()
        resolve()
      }, 8_000)

      tempWs.onopen = () => {
        const sv = Y.encodeStateVector(doc)
        encrypt(sv, params.encKey).then(payload => {
          const env: Envelope = { protocolVersion: 1, type: 'sync_step_1', roomId: params.roomId, payload }
          tempWs.send(serializeEnvelope(env))
        }).catch(console.error)
      }

      tempWs.onmessage = async (event: MessageEvent) => {
        try {
          const msg = parseServerMessage(event.data)
          if (msg.type === 'welcome') return
          const env = msg as Envelope
          if (env.type === 'sync_step_2' || env.type === 'update' || env.type === 'snapshot') {
            const update = await decrypt(env.payload, params.encKey)
            Y.applyUpdate(doc, update, SYNC_ORIGIN)
            provider.lastSyncAt = Date.now()
          }
          if (env.type === 'sync_step_2') {
            clearTimeout(timeout)
            tempWs.close()
            resolve()
          }
        } catch (err) {
          console.warn('[WsSyncProvider] OneShot error:', err)
        }
      }

      tempWs.onclose = () => {
        clearTimeout(timeout)
        resolve()
      }

      tempWs.onerror = () => {
        clearTimeout(timeout)
        resolve()
      }
    })
  }

  return provider
}

// Module-level singleton for the service worker
let _provider: WsSyncProvider | null = null

export function getSyncProvider(): WsSyncProvider | null {
  return _provider
}

export async function initSyncProvider(): Promise<WsSyncProvider | null> {
  const stored = await chrome.storage.local.get(['linkverse_secret', 'linkverse_ws_url'])
  const { linkverse_secret: secret, linkverse_ws_url: wsUrl } = stored
  if (!secret || !wsUrl) return null

  const { deriveKeys } = await import('./crypto')
  const { encKey, roomId } = await deriveKeys(secret)

  if (_provider) _provider.disconnect()
  _provider = createWsSyncProvider({ wsUrl, roomId, encKey })
  return _provider
}
