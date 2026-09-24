import { useEffect, useState } from 'react'
import { SYNC_ACCESS_STORAGE_KEY } from '../../shared/supabaseConfig'
import type { SyncAccess } from '../../background/sync/access'

/**
 * Whether the signed-in account may sync, as last checked by the service
 * worker (background/sync/access.ts). Null while unknown or for another user,
 * which callers treat as "not syncing".
 */
export function useSyncAccess(userId: string | null): SyncAccess | null {
  const [access, setAccess] = useState<SyncAccess | null>(null)

  useEffect(() => {
    if (!userId) {
      setAccess(null)
      return
    }
    const accept = (v: unknown) => {
      const a = v as SyncAccess | undefined
      setAccess(a && a.userId === userId ? a : null)
    }
    chrome.storage.local.get(SYNC_ACCESS_STORAGE_KEY).then((res) => accept(res[SYNC_ACCESS_STORAGE_KEY]))
    const listener = (changes: { [key: string]: chrome.storage.StorageChange }, area: string) => {
      if (area === 'local' && SYNC_ACCESS_STORAGE_KEY in changes) accept(changes[SYNC_ACCESS_STORAGE_KEY].newValue)
    }
    chrome.storage.onChanged.addListener(listener)
    return () => chrome.storage.onChanged.removeListener(listener)
  }, [userId])

  return access
}
