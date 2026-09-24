import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { Link, Collection } from '../../types/interfaces'
import { useLibrary } from './useLibrary'
import { useSync } from '../hooks/useSync'
import { usePrefs } from '../lib/prefs'
import { useLinkActions } from '../hooks/useLinkActions'
import { signOutThisDevice } from '../hooks/useAuth'
import {
  DEFAULT_FILTERS, type Filters, applyFilters, collectionCounts, domainCounts, tagCounts, viewCounts,
} from './filters'
import type { SettingsTab } from '../components/SettingsDialog'
import { getThemePref, setThemePref, watchTheme, type ThemePref } from '../../shared/theme'

/** Everything the popup and the full-page library share. `session` is null
 * when signed out: the library is then the local store on this device. */
export function useWorkspace(session: Session | null, authLoading: boolean) {
  const userId = session?.user.id ?? null
  const library = useLibrary(userId ?? 'local')
  const sync = useSync(userId, authLoading, library.reload)
  const [prefs, setPrefs] = usePrefs()
  const [theme, setTheme] = useState<ThemePref>(getThemePref)

  useEffect(() => watchTheme(p => setTheme(p)), [])
  const changeTheme = useCallback((t: ThemePref) => { setThemePref(t); setTheme(t) }, [])

  // ── Filters ──
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS)
  const patchFilters = useCallback((p: Partial<Filters>) => setFilters(f => ({ ...f, ...p })), [])
  const resetFilters = useCallback(() => setFilters(f => ({ ...DEFAULT_FILTERS, sort: f.sort })), [])
  const deferredQuery = useDeferredValue(filters.query)

  const visible = useMemo(
    () => applyFilters(library.links, { ...filters, query: deferredQuery }),
    [library.links, filters, deferredQuery],
  )
  const counts = useMemo(() => viewCounts(library.links), [library.links])
  const colCounts = useMemo(() => collectionCounts(library.links), [library.links])
  const tags = useMemo(() => tagCounts(library.links), [library.links])
  const domains = useMemo(() => domainCounts(library.links), [library.links])
  const tagNames = useMemo(() => tags.map(([t]) => t), [tags])

  // ── Dialog state ──
  const [editing, setEditing] = useState<Link | null>(null)
  const [settings, setSettings] = useState<{ open: boolean; tab: SettingsTab }>({ open: false, tab: 'general' })
  const [newCollection, setNewCollection] = useState<{ open: boolean; then?: (c: Collection) => void }>({ open: false })
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)

  const openSettings = useCallback((tab: SettingsTab = 'general') => setSettings({ open: true, tab }), [])
  const openNewCollection = useCallback((then?: (c: Collection) => void) => setNewCollection({ open: true, then }), [])

  const actions = useLinkActions(library, { openInBackground: prefs.openInBackground, onEdit: setEditing })

  // Keep the edit dialog showing the freshest copy of its link.
  const editingLive = editing ? library.links.find(l => l.id === editing.id) ?? editing : null

  const signOut = useCallback(() => {
    setSettings(s => ({ ...s, open: false }))
    signOutThisDevice()
  }, [])

  return {
    session, user: session?.user ?? null, library, sync, prefs, setPrefs, theme, changeTheme,
    filters, patchFilters, resetFilters, visible, counts, colCounts, tags, tagNames, domains,
    editing: editingLive, setEditing,
    settings, setSettings, openSettings,
    newCollection, setNewCollection, openNewCollection,
    shortcutsOpen, setShortcutsOpen, paletteOpen, setPaletteOpen,
    actions, signOut,
  }
}

export type Workspace = ReturnType<typeof useWorkspace>
