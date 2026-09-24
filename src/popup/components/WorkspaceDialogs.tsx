import React, { useMemo } from 'react'
import { FolderPlus, Keyboard, LibraryBig, Moon, RefreshCw, Settings, Sun } from 'lucide-react'
import type { Workspace } from '../state/useWorkspace'
import { LinkEditor } from './LinkEditor'
import { SettingsDialog } from './SettingsDialog'
import { CreateCollectionDialog } from './CreateCollectionDialog'
import { ShortcutsDialog, MOD } from './ShortcutsDialog'
import { CommandPalette, type Command } from './CommandPalette'
import { resolveTheme } from '../../shared/theme'
import { openLibraryPage } from '../lib/api'
import { SyncConsentDialogs } from './SyncConsentDialogs'

/** Dialogs shared by the popup and the library page. */
export function WorkspaceDialogs({ ws, surface, extraCommands = [] }: { ws: Workspace; surface: 'popup' | 'library'; extraCommands?: Command[] }) {
  const { library } = ws
  const popup = surface === 'popup'

  const commands = useMemo<Command[]>(() => {
    const dark = resolveTheme(ws.theme) === 'dark'
    const base: Command[] = [
      ...extraCommands,
      { id: 'new-collection', label: 'New collection', icon: <FolderPlus size={15} />, run: () => ws.openNewCollection(), keywords: 'create folder' },
      { id: 'theme', label: dark ? 'Switch to light theme' : 'Switch to dark theme', icon: dark ? <Sun size={15} /> : <Moon size={15} />, run: () => ws.changeTheme(dark ? 'light' : 'dark'), keywords: 'appearance mode' },
      ...(ws.sync.status === 'off' ? [] : [
        { id: 'sync', label: 'Sync now', icon: <RefreshCw size={15} />, run: () => ws.sync.syncNow(), keywords: 'refresh' },
      ]),
      { id: 'settings', label: 'Settings', icon: <Settings size={15} />, run: () => ws.openSettings(), shortcut: ',', keywords: 'preferences export import account' },
      { id: 'shortcuts', label: 'Keyboard shortcuts', icon: <Keyboard size={15} />, run: () => ws.setShortcutsOpen(true), shortcut: '?' },
    ]
    if (popup) base.splice(extraCommands.length, 0, { id: 'library', label: 'Open full library', icon: <LibraryBig size={15} />, run: () => openLibraryPage(), keywords: 'page tab' })
    return base
  }, [ws, popup, extraCommands])

  return (
    <>
      {ws.editing && (
        <LinkEditor
          link={ws.editing}
          collections={library.collections}
          tagSuggestions={ws.tagNames}
          variant={popup ? 'sheet' : 'drawer'}
          onClose={() => ws.setEditing(null)}
          onSave={(id, p) => library.patch(id, p, 'Changes saved')}
          onDelete={l => library.remove([l.id])}
          onCreateCollection={library.createCollection}
        />
      )}
      <SettingsDialog
        open={ws.settings.open}
        tab={ws.settings.tab}
        onTab={tab => ws.setSettings({ open: true, tab })}
        onClose={() => ws.setSettings(s => ({ ...s, open: false }))}
        user={ws.user}
        library={library}
        prefs={ws.prefs}
        setPrefs={ws.setPrefs}
        theme={ws.theme}
        onTheme={ws.changeTheme}
        onNewCollection={() => ws.openNewCollection()}
        onSignOut={ws.signOut}
        variant={popup ? 'sheet' : 'center'}
      />
      <CreateCollectionDialog
        open={ws.newCollection.open}
        variant={popup ? 'sheet' : 'center'}
        onClose={() => ws.setNewCollection({ open: false })}
        onCreate={library.createCollection}
        onRecolor={library.recolorCollection}
        onCreated={c => ws.newCollection.then?.(c)}
      />
      <ShortcutsDialog open={ws.shortcutsOpen} onClose={() => ws.setShortcutsOpen(false)} />
      <CommandPalette
        open={ws.paletteOpen}
        onClose={() => ws.setPaletteOpen(false)}
        commands={commands}
        links={ws.library.links}
        collections={library.collections}
        tags={ws.tagNames}
        onOpenLink={ws.actions.open}
        onCollection={id => ws.patchFilters({ collectionId: id, view: 'all' })}
        onTag={t => ws.patchFilters({ tags: [t] })}
      />
      {ws.user && <SyncConsentDialogs userId={ws.user.id} access={ws.sync.access} onChanged={library.reload} />}
    </>
  )
}

export { MOD }
