import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest'
import * as Y from 'yjs'
import { createWsSyncProvider } from '../wsSyncProvider'
import { deriveKeys } from '../crypto'

class MockWebSocket {
  static OPEN = 1
  static CLOSING = 2
  static CLOSED = 3
  readyState = MockWebSocket.OPEN
  onopen: (() => void) | null = null
  onmessage: ((event: MessageEvent) => void) | null = null
  onclose: (() => void) | null = null
  onerror: ((e: unknown) => void) | null = null
  sent: string[] = []

  constructor(_url: string) {
    mockWsInstance = this
  }

  send(data: string) { this.sent.push(data) }
  close() { this.readyState = MockWebSocket.CLOSED; this.onclose?.() }
  simulateOpen() { this.readyState = MockWebSocket.OPEN; this.onopen?.() }
  simulateMessage(data: string) { this.onmessage?.({ data } as MessageEvent) }
}

let mockWsInstance: MockWebSocket
vi.stubGlobal('WebSocket', MockWebSocket)

describe('wsSyncProvider', () => {
  let doc: Y.Doc
  let encKey: CryptoKey
  let roomId: string

  beforeEach(async () => {
    doc = new Y.Doc()
    const keys = await deriveKeys(await (await import('../crypto')).generateLibrarySecret())
    encKey = keys.encKey
    roomId = keys.roomId
  })

  test('provider sends sync_step_1 on connect', async () => {
    const provider = createWsSyncProvider({ wsUrl: 'ws://localhost:9000', roomId, encKey, doc })
    provider.connect()
    mockWsInstance.simulateOpen()
    mockWsInstance.simulateMessage(JSON.stringify({ type: 'welcome', seq: 0, needsSnapshot: false }))
    await new Promise(r => setTimeout(r, 10))
    const step1 = provider.sent.find(s => JSON.parse(s).type === 'sync_step_1')
    expect(step1).toBeDefined()
    provider.disconnect()
  })

  test('provider status transitions: disconnected → connecting → syncing', () => {
    const provider = createWsSyncProvider({ wsUrl: 'ws://localhost:9000', roomId, encKey, doc })
    const statuses: string[] = []
    provider.onStatusChange = (s) => statuses.push(s)
    provider.connect()
    expect(statuses).toContain('connecting')
    mockWsInstance.simulateOpen()
    expect(statuses).toContain('syncing')
    provider.disconnect()
    expect(statuses).toContain('disconnected')
  })

  test('provider sends update when Y.Doc changes after connect', async () => {
    const provider = createWsSyncProvider({ wsUrl: 'ws://localhost:9000', roomId, encKey, doc })
    provider.connect()
    mockWsInstance.simulateOpen()
    mockWsInstance.simulateMessage(JSON.stringify({ type: 'welcome', seq: 0, needsSnapshot: false }))
    await new Promise(r => setTimeout(r, 10))

    doc.getMap('links').set('l1', { id: 'l1', url: 'https://example.com' })
    await new Promise(r => setTimeout(r, 10))

    const update = provider.sent.find(s => JSON.parse(s).type === 'update')
    expect(update).toBeDefined()
    provider.disconnect()
  })
})
