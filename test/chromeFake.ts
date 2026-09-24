// Minimal in-memory chrome.storage.local for code that reads it at load time
// (sync/clock.ts) or keeps state in it (the active-store switch, the outbox).
// Imported first by runner.ts.
export const storage = new Map<string, unknown>()

;(globalThis as unknown as { chrome: unknown }).chrome = {
  storage: {
    local: {
      get: async (k: string | string[]) => {
        const keys = Array.isArray(k) ? k : [k]
        return Object.fromEntries(keys.filter((x) => storage.has(x)).map((x) => [x, storage.get(x)]))
      },
      set: async (o: Record<string, unknown>) => { for (const [k, v] of Object.entries(o)) storage.set(k, v) },
      remove: async (k: string | string[]) => { for (const x of Array.isArray(k) ? k : [k]) storage.delete(x) },
    },
  },
}
