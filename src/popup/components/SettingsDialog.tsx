import React, { useMemo } from 'react'
import { Database, FolderOpen, Hash, SlidersHorizontal, UserRound } from 'lucide-react'
import type { User } from '@supabase/supabase-js'
import type { Library } from '../state/useLibrary'
import type { Prefs } from '../lib/prefs'
import type { ThemePref } from '../../shared/theme'
import { collectionCounts, tagCounts } from '../state/filters'
import { Dialog } from './ui/Dialog'
import { SegmentedControl } from './ui/SegmentedControl'
import { GeneralSettings } from './settings/GeneralSettings'
import { CollectionsSettings } from './settings/CollectionsSettings'
import { TagsSettings } from './settings/TagsSettings'
import { AccountSettings, SignedOutAccount } from './settings/AccountSettings'
import { DataSettings } from './settings/DataSettings'

export type SettingsTab = 'general' | 'collections' | 'tags' | 'account' | 'data'

interface Props {
  open: boolean
  tab: SettingsTab
  onTab: (t: SettingsTab) => void
  onClose: () => void
  /** Null when signed out. */
  user: User | null
  library: Library
  prefs: Prefs
  setPrefs: (p: Partial<Prefs>) => void
  theme: ThemePref
  onTheme: (t: ThemePref) => void
  onNewCollection: () => void
  onSignOut: () => void
  variant?: 'center' | 'sheet'
}

export function SettingsDialog(props: Props) {
  const { open, tab, onTab, onClose, user, library, prefs, setPrefs, theme, onTheme, onNewCollection, onSignOut, variant = 'center' } = props
  const counts = useMemo(() => collectionCounts(library.links), [library.links])
  const tags = useMemo(() => tagCounts(library.links), [library.links])
  // The popup sheet is 400px wide: five labelled tabs only fit without icons.
  const ic = (node: React.ReactNode) => (variant === 'center' ? node : undefined)

  return (
    <Dialog open={open} onClose={onClose} title="Settings" variant={variant} size="lg" bodyClassName="!px-0" fixedHeight>
      <div className="sticky top-0 z-10 px-4 pb-3 bg-surface-2">
        <SegmentedControl<SettingsTab>
          label="Settings sections"
          fill
          size="sm"
          value={tab}
          onChange={onTab}
          options={[
            { value: 'general', label: 'General', icon: ic(<SlidersHorizontal size={12} />) },
            { value: 'collections', label: 'Collections', icon: ic(<FolderOpen size={12} />) },
            { value: 'tags', label: 'Tags', icon: ic(<Hash size={12} />) },
            { value: 'account', label: 'Account', icon: ic(<UserRound size={12} />) },
            { value: 'data', label: 'Data', icon: ic(<Database size={12} />) },
          ]}
        />
      </div>
      <div className="px-4" role="tabpanel">
        {tab === 'general' && <GeneralSettings prefs={prefs} setPrefs={setPrefs} theme={theme} onTheme={onTheme} collections={library.collections} onCreateCollection={library.createCollection} />}
        {tab === 'collections' && <CollectionsSettings library={library} counts={counts} onNew={onNewCollection} />}
        {tab === 'tags' && <TagsSettings library={library} tags={tags} />}
        {tab === 'account' && (user ? <AccountSettings user={user} onSignOut={onSignOut} /> : <SignedOutAccount />)}
        {tab === 'data' && <DataSettings library={library} />}
      </div>
    </Dialog>
  )
}
