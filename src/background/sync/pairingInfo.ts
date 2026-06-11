import { generateLibrarySecret, deriveKeys } from './crypto'

const DEFAULT_WS_URL = 'wss://sync.linkverse.dev'

export interface PairingInfo {
  secret: string   // base64 32-byte library secret
  wsUrl: string
  roomId: string   // 64-hex, derived from secret
  created: boolean // true if this call minted (and persisted) a fresh secret
}

// Returns the stored pairing info, minting and persisting a fresh secret only
// when the extension has none — a paired extension never generates a new
// secret, so devices already in its library are never stranded.
export async function getOrCreatePairingInfo(): Promise<PairingInfo> {
  const stored = await chrome.storage.local.get(['linkverse_secret', 'linkverse_ws_url'])
  let secret = stored.linkverse_secret as string | undefined
  const wsUrl = (stored.linkverse_ws_url as string | undefined) ?? DEFAULT_WS_URL
  let created = false
  if (!secret) {
    secret = await generateLibrarySecret()
    await chrome.storage.local.set({ linkverse_secret: secret, linkverse_ws_url: wsUrl })
    created = true
  }
  const { roomId } = await deriveKeys(secret)
  return { secret, wsUrl, roomId, created }
}

// Exact payload shape the mobile app's handleScanQR parses.
export function buildQrPayload(info: Pick<PairingInfo, 'secret' | 'wsUrl' | 'roomId'>): string {
  return JSON.stringify({ docId: info.roomId, secret: info.secret, wsUrl: info.wsUrl })
}
