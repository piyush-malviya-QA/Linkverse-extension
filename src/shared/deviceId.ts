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

/**
 * A human-readable name for this browser, written alongside the heartbeat so the
 * sync-status UI can name devices (like the active-sessions screen does) instead
 * of showing a generic "other device". Derived from the user agent as
 * "<browser> · <os>" (e.g. "Chrome · macOS").
 */
export function getDeviceName(): string {
  const ua = navigator.userAgent
  const browser = /edg/i.test(ua)
    ? 'Edge'
    : /chrome|crios/i.test(ua)
      ? 'Chrome'
      : /firefox|fxios/i.test(ua)
        ? 'Firefox'
        : /safari/i.test(ua)
          ? 'Safari'
          : 'Browser'
  const os = /windows/i.test(ua)
    ? 'Windows'
    : /mac os|macintosh/i.test(ua)
      ? 'macOS'
      : /android/i.test(ua)
        ? 'Android'
        : /iphone|ipad|ios/i.test(ua)
          ? 'iOS'
          : /linux/i.test(ua)
            ? 'Linux'
            : ''
  return os ? `${browser} · ${os}` : browser
}
