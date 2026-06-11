export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}

export async function generateLibrarySecret(): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return bytesToBase64(bytes)
}

export async function deriveKeys(
  librarySecret: string
): Promise<{ encKey: CryptoKey; roomId: string }> {
  const secretBytes = base64ToBytes(librarySecret)

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    secretBytes,
    { name: 'HKDF' },
    false,
    ['deriveKey', 'deriveBits']
  )

  const encKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(32),
      info: new TextEncoder().encode('linkverse-enc-key-v1'),
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )

  const roomIdBits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(32),
      info: new TextEncoder().encode('linkverse-room-id-v1'),
    },
    keyMaterial,
    256
  )

  const roomId = bytesToHex(new Uint8Array(roomIdBits))
  return { encKey, roomId }
}

export async function encrypt(plaintext: Uint8Array, encKey: CryptoKey): Promise<string> {
  const nonce = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce },
    encKey,
    plaintext
  )
  const combined = new Uint8Array(12 + ciphertext.byteLength)
  combined.set(nonce, 0)
  combined.set(new Uint8Array(ciphertext), 12)
  return bytesToBase64(combined)
}

export async function decrypt(payload: string, encKey: CryptoKey): Promise<Uint8Array> {
  const raw = base64ToBytes(payload)
  if (raw.length < 28) throw new Error('Payload too short')
  const nonce = raw.slice(0, 12)
  const ciphertext = raw.slice(12)
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: nonce },
    encKey,
    ciphertext
  )
  return new Uint8Array(plaintext)
}
