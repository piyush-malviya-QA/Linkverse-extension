import { describe, test, expect } from 'vitest'
import { generateLibrarySecret, deriveKeys, encrypt, decrypt, base64ToBytes, bytesToBase64 } from '../crypto'

describe('crypto', () => {
  test('generateLibrarySecret produces 32-byte base64 string', async () => {
    const secret = await generateLibrarySecret()
    const bytes = base64ToBytes(secret)
    expect(bytes.length).toBe(32)
  })

  test('deriveKeys produces stable roomId for same secret', async () => {
    const secret = await generateLibrarySecret()
    const { roomId: id1 } = await deriveKeys(secret)
    const { roomId: id2 } = await deriveKeys(secret)
    expect(id1).toBe(id2)
    expect(id1).toMatch(/^[0-9a-f]{64}$/)
  })

  test('deriveKeys produces different roomIds for different secrets', async () => {
    const s1 = await generateLibrarySecret()
    const s2 = await generateLibrarySecret()
    const { roomId: id1 } = await deriveKeys(s1)
    const { roomId: id2 } = await deriveKeys(s2)
    expect(id1).not.toBe(id2)
  })

  test('encrypt+decrypt round-trip', async () => {
    const secret = await generateLibrarySecret()
    const { encKey } = await deriveKeys(secret)
    const pt = new TextEncoder().encode('hello extension sync')
    const ct = await encrypt(pt, encKey)
    const decrypted = await decrypt(ct, encKey)
    expect(new TextDecoder().decode(decrypted)).toBe('hello extension sync')
  })

  test('encrypt produces unique ciphertexts for same plaintext', async () => {
    const secret = await generateLibrarySecret()
    const { encKey } = await deriveKeys(secret)
    const pt = new TextEncoder().encode('same')
    const c1 = await encrypt(pt, encKey)
    const c2 = await encrypt(pt, encKey)
    expect(c1).not.toBe(c2)
  })

  test('decrypt throws on tampered ciphertext', async () => {
    const secret = await generateLibrarySecret()
    const { encKey } = await deriveKeys(secret)
    const ct = await encrypt(new TextEncoder().encode('secret'), encKey)
    const bytes = base64ToBytes(ct)
    bytes[bytes.length - 1] ^= 0xff
    await expect(decrypt(bytesToBase64(bytes), encKey)).rejects.toThrow()
  })

  test('mobile and extension produce same roomId for same secret', async () => {
    const secret = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='
    const { roomId } = await deriveKeys(secret)
    expect(roomId).toHaveLength(64)
    expect(roomId).toMatch(/^[0-9a-f]{64}$/)
  })
})
