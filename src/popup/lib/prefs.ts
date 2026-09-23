import { useCallback, useEffect, useState } from 'react'

// Stored in chrome.storage.local (not localStorage) because the service worker
// reads defaultCollectionId for quick-save and context-menu saves.
export interface Prefs {
  defaultCollectionId: string | null
  openInBackground: boolean
  showShortcutBar: boolean
  markSavedPages: boolean
  density: 'comfortable' | 'compact'
  libraryLayout: 'grid' | 'list'
}

export const DEFAULT_PREFS: Prefs = {
  defaultCollectionId: null,
  openInBackground: true,
  showShortcutBar: true,
  markSavedPages: false,
  density: 'comfortable',
  libraryLayout: 'grid',
}

const KEY = 'lv_prefs'

export async function loadPrefs(): Promise<Prefs> {
  const res = await chrome.storage.local.get(KEY)
  return { ...DEFAULT_PREFS, ...(res[KEY] as Partial<Prefs> | undefined) }
}

export function usePrefs(): [Prefs, (patch: Partial<Prefs>) => void] {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS)

  useEffect(() => {
    let alive = true
    loadPrefs().then(p => { if (alive) setPrefs(p) })
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && KEY in changes) {
        setPrefs({ ...DEFAULT_PREFS, ...(changes[KEY].newValue as Partial<Prefs> | undefined) })
      }
    }
    chrome.storage.onChanged.addListener(onChange)
    return () => { alive = false; chrome.storage.onChanged.removeListener(onChange) }
  }, [])

  const update = useCallback((patch: Partial<Prefs>) => {
    setPrefs(prev => {
      const next = { ...prev, ...patch }
      chrome.storage.local.set({ [KEY]: next })
      return next
    })
  }, [])

  return [prefs, update]
}
