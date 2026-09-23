import React from 'react'
import { Keyboard, Laptop, Moon, Sun } from 'lucide-react'
import type { Collection } from '../../../types/interfaces'
import type { Prefs } from '../../lib/prefs'
import type { ThemePref } from '../../../shared/theme'
import { Switch } from '../ui/Switch'
import { Field } from '../ui/Input'
import { SegmentedControl } from '../ui/SegmentedControl'
import { Button } from '../ui/Button'
import { CollectionSelect } from '../CollectionSelect'
import { useToast } from '../ui/Toast'

interface Props {
  prefs: Prefs
  setPrefs: (p: Partial<Prefs>) => void
  theme: ThemePref
  onTheme: (t: ThemePref) => void
  collections: Collection[]
  onCreateCollection: (name: string) => Promise<Collection>
}

export function GeneralSettings({ prefs, setPrefs, theme, onTheme, collections, onCreateCollection }: Props) {
  const toast = useToast()

  async function toggleMarkSaved(on: boolean) {
    if (on) {
      // Must run inside the click gesture. Optional so updates never add an
      // install-time warning.
      const granted = await chrome.permissions.request({ permissions: ['tabs'] }).catch(() => false)
      if (!granted) {
        toast({ message: 'Permission not granted', tone: 'error' })
        return
      }
    } else {
      await chrome.permissions.remove({ permissions: ['tabs'] }).catch(() => false)
      chrome.action.setBadgeText({ text: '' })
    }
    setPrefs({ markSavedPages: on })
  }

  return (
    <div className="flex flex-col gap-5">
      <Field label="Appearance">
        <SegmentedControl<ThemePref>
          label="Theme"
          fill
          value={theme}
          onChange={onTheme}
          options={[
            { value: 'system', label: 'System', icon: <Laptop size={13} /> },
            { value: 'light', label: 'Light', icon: <Sun size={13} /> },
            { value: 'dark', label: 'Dark', icon: <Moon size={13} /> },
          ]}
        />
      </Field>

      <Field label="Default collection" hint="Pre-selected when saving, and used by quick-save (Alt+Shift+S) and right-click saves.">
        <CollectionSelect collections={collections} value={prefs.defaultCollectionId} onChange={id => setPrefs({ defaultCollectionId: id })} onCreate={onCreateCollection} />
      </Field>

      <div className="flex flex-col divide-y divide-line -my-1">
        <Switch
          label="Open links in the background"
          description="Keep the popup open while links load in new tabs."
          checked={prefs.openInBackground}
          onChange={v => setPrefs({ openInBackground: v })}
        />
        <Switch
          label="Mark saved pages"
          description="Show a ✓ on the toolbar icon when the current page is already saved. Needs tab access."
          checked={prefs.markSavedPages}
          onChange={toggleMarkSaved}
        />
        <Switch
          label="Show shortcut hints"
          description="Keyboard hint bar at the bottom of the popup."
          checked={prefs.showShortcutBar}
          onChange={v => setPrefs({ showShortcutBar: v })}
        />
        <Switch
          label="Compact rows"
          description="Denser list with one-line titles."
          checked={prefs.density === 'compact'}
          onChange={v => setPrefs({ density: v ? 'compact' : 'comfortable' })}
        />
      </div>

      <Button variant="secondary" icon={<Keyboard size={14} />} onClick={() => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })}>
        Customize browser shortcuts
      </Button>
    </div>
  )
}
