import { useEffect, useRef } from 'react'

export type HotkeyMap = Record<string, (e: KeyboardEvent) => void>

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null
  if (!t) return false
  return t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)
}

/**
 * Global single-key shortcuts. Keys: 'j', 'Enter', 'Backspace', 'mod+k',
 * 'shift+?'… Plain keys are ignored while typing or while a dialog/menu is
 * open; 'mod+' combos always fire. Handlers are read through a ref so callers
 * can pass a fresh map every render.
 */
export function useHotkeys(map: HotkeyMap, enabled = true) {
  const ref = useRef(map)
  ref.current = map

  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      const mod = e.metaKey || e.ctrlKey
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
      const combo = mod ? `mod+${key}` : e.shiftKey && e.key.length === 1 && !/[a-z]/i.test(e.key) ? e.key : key
      const handler = ref.current[combo]
      if (!handler) return
      if (!mod) {
        if (isTyping(e) && key !== 'Escape') return
        if (document.querySelector('[role="dialog"],[role="menu"]')) return
        if (e.altKey) return
      }
      e.preventDefault()
      handler(e)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enabled])
}
