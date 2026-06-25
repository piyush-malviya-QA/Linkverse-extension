// chrome.storage.local-backed storage adapter for Supabase auth persistence.
//
// The extension popup has no SecureStore (that's the mobile app's durable store);
// chrome.storage.local is the right durable, async key/value store here. It
// survives popup close/reopen and is shared across the extension's contexts.
//
// Supabase's `storage` option expects an object with async
// getItem/setItem/removeItem returning string | null.
export const chromeStorageAdapter = {
  async getItem(key: string): Promise<string | null> {
    const result = await chrome.storage.local.get(key)
    return (result[key] as string | undefined) ?? null
  },
  async setItem(key: string, value: string): Promise<void> {
    await chrome.storage.local.set({ [key]: value })
  },
  async removeItem(key: string): Promise<void> {
    await chrome.storage.local.remove(key)
  },
}
