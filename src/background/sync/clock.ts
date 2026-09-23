// Device-vs-server clock offset, applied to locally stamped edit times so a
// device with a wrong clock doesn't always win or always lose LWW conflicts.
// Measured from sync_pull's server_now; persisted so writes made right after a
// service-worker restart already use it.

const STORAGE_KEY = 'lv-clock-skew-ms'
let skewMs = 0

void chrome.storage.local.get(STORAGE_KEY).then((res) => {
  const v = Number(res[STORAGE_KEY])
  if (Number.isFinite(v)) skewMs = v
}).catch(() => {})

export function nowIso(): string {
  return new Date(Date.now() + skewMs).toISOString()
}

export async function setClockSkewMs(ms: number): Promise<void> {
  skewMs = ms
  await chrome.storage.local.set({ [STORAGE_KEY]: Math.round(ms) })
}
