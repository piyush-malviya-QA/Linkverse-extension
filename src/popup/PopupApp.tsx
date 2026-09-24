import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BookmarkPlus, Command as CommandIcon, Inbox, LibraryBig, SearchX } from 'lucide-react'
import type { Session } from '@supabase/supabase-js'
import { useWorkspace } from './state/useWorkspace'
import { type View, VIEW_LABELS } from './state/filters'
import { useHotkeys } from './hooks/useHotkeys'
import { openLibraryPage } from './lib/api'
import { Brand } from './components/Brand'
import { SyncIndicator } from './components/SyncIndicator'
import { AccountMenu } from './components/AccountMenu'
import { CurrentPage } from './components/CurrentPage'
import { FilterMenu, SortMenu, CollectionRail, ActiveFilterChips } from './components/FilterControls'
import { LinkList } from './components/LinkList'
import { LinkItem } from './components/LinkItem'
import { WorkspaceDialogs, MOD } from './components/WorkspaceDialogs'
import { IconButton, Button } from './components/ui/Button'
import { SearchField } from './components/ui/Input'
import { SegmentedControl } from './components/ui/SegmentedControl'
import { LinkSkeleton } from './components/ui/Skeleton'
import { EmptyState } from './components/ui/EmptyState'
import { Kbd } from './components/ui/Kbd'

const POPUP_VIEWS: View[] = ['all', 'unread', 'pinned', 'archived']

export function PopupApp({ session, authLoading }: { session: Session | null; authLoading: boolean }) {
  const ws = useWorkspace(session, authLoading)
  const { library, filters, patchFilters, visible, actions, prefs } = ws
  const [focus, setFocus] = useState(-1)
  const searchRef = useRef<HTMLInputElement>(null)
  const saveRef = useRef<(() => void) | null>(null)

  // Reset keyboard focus when the result set changes shape.
  useEffect(() => { setFocus(-1) }, [filters])

  const focused = focus >= 0 ? visible[focus] : undefined
  const withFocused = (fn: (l: NonNullable<typeof focused>) => void) => () => { if (focused) fn(focused) }

  useHotkeys({
    'mod+k': () => ws.setPaletteOpen(true),
    '/': () => searchRef.current?.focus(),
    '?': () => ws.setShortcutsOpen(true),
    ',': () => ws.openSettings(),
    j: () => setFocus(i => Math.min(i + 1, visible.length - 1)),
    ArrowDown: () => setFocus(i => Math.min(i + 1, visible.length - 1)),
    k: () => setFocus(i => Math.max(i - 1, 0)),
    ArrowUp: () => setFocus(i => Math.max(i - 1, 0)),
    Enter: () => { if (focused) actions.open(focused); else saveRef.current?.() },
    o: withFocused(actions.open),
    e: withFocused(actions.edit),
    p: withFocused(actions.togglePin),
    r: withFocused(actions.toggleRead),
    a: withFocused(actions.toggleArchive),
    c: withFocused(actions.copy),
    Backspace: withFocused(actions.remove),
    Delete: withFocused(actions.remove),
    Escape: () => setFocus(-1),
  })

  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && visible.length) { e.preventDefault(); setFocus(0); searchRef.current?.blur() }
    if (e.key === 'Enter' && visible.length) { e.preventDefault(); actions.open(visible[0]) }
  }

  const renderItem = useCallback((link: (typeof visible)[number], i: number) => (
    <div className="px-1.5">
      <LinkItem
        link={link}
        collection={link.collectionId ? library.collectionById.get(link.collectionId) : undefined}
        collections={library.collections}
        actions={actions}
        compact={prefs.density === 'compact'}
        focused={i === focus}
      />
    </div>
  ), [library.collectionById, library.collections, actions, prefs.density, focus])

  const isEmptyLibrary = library.phase === 'ready' && library.links.length === 0
  const noResults = library.phase === 'ready' && !isEmptyLibrary && visible.length === 0
  const hasFilters = !!(filters.query || filters.collectionId || filters.tags.length || filters.domain)

  const viewOptions = useMemo(
    () => POPUP_VIEWS.map(v => ({ value: v, label: VIEW_LABELS[v], count: v === 'all' ? undefined : ws.counts[v] })),
    [ws.counts],
  )

  const extraCommands = useMemo(() => [
    { id: 'save', label: 'Save current page', icon: <BookmarkPlus size={15} />, run: () => saveRef.current?.(), shortcut: '↵', keywords: 'add bookmark' },
  ], [])

  return (
    <div className="relative flex flex-col h-screen w-full bg-bg text-ink overflow-hidden">
      {/* Header */}
      <header className="sticky top-0 z-20 flex items-center gap-1 h-[52px] pl-3.5 pr-2.5 border-b border-line bg-glass shrink-0">
        <Brand size={26} className="mr-auto" />
        <IconButton label="Command palette" shortcut={`${MOD}K`} onClick={() => ws.setPaletteOpen(true)}>
          <CommandIcon size={15} />
        </IconButton>
        <SyncIndicator status={ws.sync.status} lastSyncedAt={ws.sync.lastSyncedAt} onSync={ws.sync.syncNow} />
        <IconButton label="Open full library" tooltipAlign="end" onClick={() => openLibraryPage()}>
          <LibraryBig size={16} />
        </IconButton>
        <AccountMenu
          user={ws.user}
          theme={ws.theme}
          onTheme={ws.changeTheme}
          onSettings={() => ws.openSettings()}
          onShortcuts={() => ws.setShortcutsOpen(true)}
          onSignOut={ws.signOut}
          onSignIn={() => ws.openSettings('account')}
        />
      </header>

      <CurrentPage
        enabled={ws.sync.storeReady}
        library={library}
        collections={library.collections}
        tagSuggestions={ws.tagNames}
        defaultCollectionId={prefs.defaultCollectionId}
        onEdit={ws.setEditing}
        saveRef={saveRef}
      />

      {/* Library controls */}
      {!isEmptyLibrary && (
        <div className="flex flex-col gap-2 pt-3 pb-2 shrink-0">
          <div className="flex items-center gap-1 px-3">
            <SearchField
              ref={searchRef}
              value={filters.query}
              onChange={q => patchFilters({ query: q })}
              onKeyDown={onSearchKey}
              placeholder={`Search ${library.links.length} links…`}
              aria-label="Search links"
              className="flex-1"
            />
            <FilterMenu filters={filters} onChange={patchFilters} tags={ws.tags} domains={ws.domains} deadCount={ws.counts.dead} />
            <SortMenu value={filters.sort} onChange={s => patchFilters({ sort: s })} />
          </div>
          <div className="px-3">
            <SegmentedControl<View>
              label="View"
              fill
              size="sm"
              value={filters.view === 'dead' ? 'all' : filters.view}
              onChange={v => patchFilters({ view: v })}
              options={viewOptions}
            />
          </div>
          {library.collections.length > 0 && (
            <CollectionRail
              collections={library.collections}
              counts={ws.colCounts}
              value={filters.collectionId}
              onChange={id => patchFilters({ collectionId: id })}
              onCreate={() => ws.openNewCollection(c => patchFilters({ collectionId: c.id }))}
              total={ws.counts.all}
            />
          )}
          <ActiveFilterChips filters={filters} onChange={patchFilters} />
        </div>
      )}

      {/* List */}
      <main className="flex-1 min-h-0 flex flex-col border-t border-line">
        {library.phase === 'loading' && <LinkSkeleton />}
        {library.phase === 'error' && (
          <EmptyState
            icon={<SearchX size={24} />}
            title="Couldn’t load your library"
            body={library.error}
            action={<Button variant="secondary" onClick={library.reload}>Try again</Button>}
          />
        )}
        {isEmptyLibrary && (
          <EmptyState
            icon={<BookmarkPlus size={24} />}
            title="Your library is empty"
            body={<>Save this page above, press <Kbd>Alt</Kbd> <Kbd>⇧</Kbd> <Kbd>S</Kbd> on any page, or right-click a link.</>}
          />
        )}
        {noResults && (
          <EmptyState
            icon={filters.view === 'unread' ? <Inbox size={24} /> : <SearchX size={24} />}
            title={filters.view === 'unread' && !hasFilters ? 'All caught up' : 'Nothing matches'}
            body={hasFilters ? 'Try a different search or clear the filters.' : `No ${VIEW_LABELS[filters.view].toLowerCase()} links yet.`}
            action={hasFilters ? <Button variant="secondary" size="sm" onClick={ws.resetFilters}>Clear filters</Button> : undefined}
          />
        )}
        {library.phase === 'ready' && visible.length > 0 && (
          <LinkList
            links={visible}
            focusedIndex={focus}
            renderItem={renderItem}
            estimate={prefs.density === 'compact' ? 46 : 72}
            className="flex-1 py-1.5"
          />
        )}
      </main>

      {prefs.showShortcutBar && library.phase === 'ready' && !isEmptyLibrary && (
        <footer className="flex items-center gap-3 h-8 px-3.5 border-t border-line text-2xs text-ink-3 shrink-0 bg-surface/40">
          <span className="flex items-center gap-1"><Kbd>/</Kbd> search</span>
          <span className="flex items-center gap-1"><Kbd>J</Kbd><Kbd>K</Kbd> move</span>
          <span className="flex items-center gap-1"><Kbd>↵</Kbd> open</span>
          <span className="flex items-center gap-1"><Kbd>E</Kbd> edit</span>
          <button type="button" onClick={() => ws.setShortcutsOpen(true)} className="ml-auto flex items-center gap-1 hover:text-ink">
            <Kbd>?</Kbd> more
          </button>
        </footer>
      )}

      <WorkspaceDialogs ws={ws} surface="popup" extraCommands={extraCommands} />
    </div>
  )
}
