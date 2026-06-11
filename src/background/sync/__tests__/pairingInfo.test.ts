import { describe, test, expect, vi, beforeEach } from 'vitest'
import { getOrCreatePairingInfo, buildQrPayload } from '../pairingInfo'
import { base64ToBytes } from '../crypto'

// In-memory chrome.storage.local stub
const store: Record<string, unknown> = {}
vi.stubGlobal('chrome', {
  storage: {
    local: {
      get: vi.fn(async (keys: string[]) =>
        Object.fromEntries(keys.filter(k => k in store).map(k => [k, store[k]]))),
      set: vi.fn(async (items: Record<string, unknown>) => { Object.assign(store, items) }),
    },
  },
})

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]
})

describe('getOrCreatePairingInfo', () => {
  test('returns existing secret and wsUrl when already paired', async () => {
    store.linkverse_secret = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='  // 32 zero bytes
    store.linkverse_ws_url = 'ws://localhost:9000'
    const info = await getOrCreatePairingInfo()
    expect(info.secret).toBe('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=')
    expect(info.wsUrl).toBe('ws://localhost:9000')
    expect(info.created).toBe(false)
    expect(info.roomId).toMatch(/^[0-9a-f]{64}$/)
  })

  test('generates and persists a 32-byte secret when unpaired', async () => {
    const info = await getOrCreatePairingInfo()
    expect(info.created).toBe(true)
    expect(base64ToBytes(info.secret).length).toBe(32)
    expect(info.wsUrl).toBe('wss://sync.linkverse.dev')
    expect(store.linkverse_secret).toBe(info.secret)
    expect(store.linkverse_ws_url).toBe('wss://sync.linkverse.dev')
  })

  test('second call returns the same secret (idempotent)', async () => {
    const first = await getOrCreatePairingInfo()
    const second = await getOrCreatePairingInfo()
    expect(second.secret).toBe(first.secret)
    expect(second.roomId).toBe(first.roomId)
    expect(second.created).toBe(false)
  })
})

describe('buildQrPayload', () => {
  test('round-trips through the JSON shape mobile parses', async () => {
    const info = await getOrCreatePairingInfo()
    const parsed = JSON.parse(buildQrPayload(info))
    expect(parsed.docId).toBe(info.roomId)
    expect(parsed.secret).toBe(info.secret)
    expect(parsed.wsUrl).toBe(info.wsUrl)
    // Mobile's handleScanQR requires secret and wsUrl to be truthy
    expect(parsed.secret).toBeTruthy()
    expect(parsed.wsUrl).toBeTruthy()
  })
})
