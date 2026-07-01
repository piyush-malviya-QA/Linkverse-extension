// Stable per-install id for this extension, used only to label this device in
// the cross-device `device_sync_state` heartbeat (see sync/syncEngine.ts). Not
// a secret, not a key — mirrors the mobile app's utils/idGenerator.ts getAppId().

const DEVICE_ID_KEY = 'lv-device-id'

export async function getDeviceId(): Promise<string> {
  const res = await chrome.storage.local.get(DEVICE_ID_KEY)
  const existing = res[DEVICE_ID_KEY] as string | undefined
  if (existing) return existing

  const id = `lv-ext_${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 8)}`
  await chrome.storage.local.set({ [DEVICE_ID_KEY]: id })
  return id
}
