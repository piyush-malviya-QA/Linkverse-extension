import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive, BookOpen, CheckSquare, Circle, CircleCheck, ExternalLink, FolderInput, FolderPlus, Hash, Inbox,
  LayoutGrid, Library as LibraryIcon, List, PanelLeft, Pin, Plus, Search, SearchX, Tag, Trash2, TriangleAlert, X,
} from 'lucide-react'
import type { Session } from '@supabase/supabase-js'
import type { Link } from '../types/interfaces'
import { useWorkspace } from './state/useWorkspace'
import { type View, VIEW_LABELS, UNCATEGORIZED, isUnread } from './state/filters'
import { useHotkeys } from './hooks/useHotkeys'
import { plural, toTag } from './lib/format'
import { Brand } from './components/Brand'
import { SyncIndicator } from './components/SyncIndicator'
import { AccountMenu } from './components/AccountMenu'
import { FilterMenu, SortMenu, ActiveFilterChips } from './components/FilterControls'
import { LinkList } from './components/LinkList'
import { LinkItem } from './components/LinkItem'
import { CollectionDot } from './components/CollectionSelect'
import { TagInput } from './components/TagInput'
import { WorkspaceDialogs, MOD } from './components/WorkspaceDialogs'
import { Button, IconButton } from './components/ui/Button'
import { SearchField } from './components/ui/Input'
import { SegmentedControl } from './components/ui/SegmentedControl'
import { Popover, MenuItem, MenuLabel } from './components/ui/Popover'
import { Kbd } from './components/ui/Kbd'
import { LinkSkeleton, Skeleton } from './components/ui/Skeleton'
import { EmptyState } from './components/ui/EmptyState'
import { cx } from './components/ui/cx'

const VIEW_ICONS: Record<View, React.ReactNode> = {
  all: <LibraryIcon size={15} />,
  unread: <Circle size={15} />,
  pinned: <Pin size={15} />,
  archived: <Archive size={15} />,
  dead: <TriangleAlert size={15} />,
}

const PAGE = 60
const SIDEBAR_KEY = 'lv_sidebar'

export function LibraryApp({ session, authLoading }: { session: Session | null; authLoading: boolean }) {
  const ws = useWorkspace(session, authLoading)
  const { library, filters, patchFilters, visible, actions, prefs, setPrefs } = ws
  const layout = prefs.libraryLayout

  const [sidebar, setSidebar] = useState(() => {
    try { return localStorage.getItem(SIDEBAR_KEY) !== '0' && window.innerWidth >= 900 } catch { return true }
  })
  useEffect(() => { try { localStorage.setItem(SIDEBAR_KEY, sidebar ? '1' : '0') } catch { /* ignore */ } }, [sidebar])

  const [focus, setFocus] = useState(-1)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const lastPicked = useRef<string | null>(null)
  const [limit, setLimit] = useState(PAGE)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const sentinel = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement | null>(null)

  useEffect(() => { setFocus(-1); setLimit(PAGE); scroller.current?.scrollTo({ top: 0 }) }, [filters])
  // Drop selections that no longer exist.
  useEffect(() => {
    setSelected(s => {
      if (!s.size) return s
      const live = new Set(library.links.map(l => l.id))
      const next = new Set([...s].filter(id => live.has(id)))
      return next.size === s.size ? s : next
    })
  }, [library.links])

  // Infinite paging for the grid.
  useEffect(() => {
    const el = sentinel.current
    if (!el || layout !== 'grid') return
    const io = new IntersectionObserver(es => { if (es[0].isIntersecting) setLimit(n => n + PAGE) }, { rootMargin: '600px' })
    io.observe(el)
    return () => io.disconnect()
  }, [layout, visible.length, limit])

  const shown = layout === 'grid' ? visible.slice(0, limit) : visible
  const focused = focus >= 0 ? visible[focus] : undefined
  useEffect(() => {
    if (focus >= limit) setLimit(l => l + PAGE)
    if (layout === 'grid' && focused) document.querySelector(`[data-link-id="${focused.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [focus, focused, layout, limit])

  // ── Selection ──
  const toggleSelect = useCallback((link: Link, shift: boolean) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (shift && lastPicked.current) {
        const ids = visible.map(l => l.id)
        const a = ids.indexOf(lastPicked.current)
        const b = ids.indexOf(link.id)
        if (a >= 0 && b >= 0) {
          for (const id of ids.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(id)
          return next
        }
      }
      if (next.has(link.id)) next.delete(link.id)
      else next.add(link.id)
      lastPicked.current = link.id
      return next
    })
  }, [visible])
  const clearSelection = () => setSelected(new Set())
  const selIds = [...selected]
  const selLinks = useMemo(() => library.links.filter(l => selected.has(l.id)), [library.links, selected])

  const withFocused = (fn: (l: Link) => void) => () => { if (focused) fn(focused) }
  useHotkeys({
    'mod+k': () => ws.setPaletteOpen(true),
    'mod+a': () => setSelected(new Set(visible.map(l => l.id))),
    '/': () => searchRef.current?.focus(),
    '?': () => ws.setShortcutsOpen(true),
    ',': () => ws.openSettings(),
    '[': () => setSidebar(s => !s),
    j: () => setFocus(i => Math.min(i + 1, visible.length - 1)),
    ArrowDown: () => setFocus(i => Math.min(i + 1, visible.length - 1)),
    k: () => setFocus(i => Math.max(i - 1, 0)),
    ArrowUp: () => setFocus(i => Math.max(i - 1, 0)),
    Enter: withFocused(actions.open),
    o: withFocused(actions.open),
    e: withFocused(actions.edit),
    p: withFocused(actions.togglePin),
    r: withFocused(actions.toggleRead),
    a: withFocused(actions.toggleArchive),
    c: withFocused(actions.copy),
    x: withFocused(l => toggleSelect(l, false)),
    Backspace: () => { if (selected.size) { library.remove(selIds); clearSelection() } else if (focused) actions.remove(focused) },
    Delete: () => { if (selected.size) { library.remove(selIds); clearSelection() } else if (focused) actions.remove(focused) },
    Escape: () => { if (selected.size) clearSelection(); else setFocus(-1) },
  })

  // ── Drag a card onto a sidebar collection ──
  const dropProps = (collectionId: string | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes('application/x-linkverse-link')) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      setDropTarget(collectionId ?? UNCATEGORIZED)
    },
    onDragLeave: () => setDropTarget(null),
    onDrop: (e: React.DragEvent) => {
      const id = e.dataTransfer.getData('application/x-linkverse-link')
      setDropTarget(null)
      if (!id) return
      e.preventDefault()
      const ids = selected.has(id) ? selIds : [id]
      const name = collectionId ? library.collectionById.get(collectionId)?.name : 'Unsorted'
      library.bulkPatch(ids, { collectionId }, `Moved ${plural(ids.length, 'link')} to ${name}`)
    },
  })

  // ── Heading ──
  const activeCollection = filters.collectionId && filters.collectionId !== UNCATEGORIZED ? library.collectionById.get(filters.collectionId) : null
  const heading = activeCollection?.name
    ?? (filters.collectionId === UNCATEGORIZED ? 'Unsorted' : filters.tags.length === 1 && filters.view === 'all' && !filters.domain ? `#${filters.tags[0]}` : VIEW_LABELS[filters.view] === 'All' ? 'All links' : VIEW_LABELS[filters.view])

  const isEmptyLibrary = library.phase === 'ready' && library.links.length === 0
  const hasFilters = !!(filters.query || filters.collectionId || filters.tags.length || filters.domain)

  const renderRow = useCallback((link: Link, i: number) => (
    <div className="px-3">
      <LinkItem
        link={link}
        collection={link.collectionId ? library.collectionById.get(link.collectionId) : undefined}
        collections={library.collections}
        actions={actions}
        compact={prefs.density === 'compact'}
        focused={i === focus}
        selectable
        selected={selected.has(link.id)}
        onToggleSelect={toggleSelect}
        draggable
      />
    </div>
  ), [library.collectionById, library.collections, actions, prefs.density, focus, selected, toggleSelect])

  const navItem = (active: boolean, extra?: string) => cx(
    'w-full flex items-center gap-2.5 h-8 px-2.5 rounded-sm text-sm text-left transition-colors duration-fast',
    active ? 'bg-accent/15 text-ink font-medium' : 'text-ink-2 hover:bg-surface-3 hover:text-ink',
    extra,
  )

  return (
    <div className="flex h-screen w-full bg-canvas text-ink overflow-hidden">
      {/* ── Sidebar ── */}
      {sidebar && (
        <div className="fixed inset-0 z-30 bg-overlay/40 min-[900px]:hidden animate-fade-in" onClick={() => setSidebar(false)} aria-hidden />
      )}
      <aside
        className={cx(
          'z-40 flex flex-col w-[256px] shrink-0 border-r border-line bg-bg transition-[margin,transform] duration-base ease-out',
          'max-[899px]:fixed max-[899px]:inset-y-0 max-[899px]:left-0 max-[899px]:shadow-3',
          sidebar ? 'ml-0' : '-ml-[256px] max-[899px]:-translate-x-full',
        )}
        aria-label="Library navigation"
      >
        <div className="flex items-center gap-1 h-14 px-4 shrink-0">
          <Brand size={28} className="mr-auto" />
          <SyncIndicator status={ws.sync.status} lastSyncedAt={ws.sync.lastSyncedAt} onSync={ws.sync.syncNow} tooltipAlign="end" />
        </div>

        <div className="px-3 pb-2">
          <button
            type="button"
            onClick={() => ws.setPaletteOpen(true)}
            className="w-full flex items-center gap-2 h-9 px-3 rounded-sm border border-line bg-surface text-sm text-ink-3 hover:border-line-strong hover:text-ink-2 transition-colors"
          >
            <Search size={14} /> <span className="flex-1 text-left">Jump to…</span> <Kbd>{MOD}</Kbd><Kbd>K</Kbd>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-3 flex flex-col gap-4">
          <div className="flex flex-col gap-0.5">
            {(['all', 'unread', 'pinned', 'archived', 'dead'] as View[]).map(v => {
              if (v === 'dead' && !ws.counts.dead) return null
              const active = filters.view === v && !filters.collectionId && !filters.tags.length && !filters.domain
              return (
                <button key={v} type="button" onClick={() => { ws.resetFilters(); patchFilters({ view: v }) }} className={navItem(active)} aria-current={active ? 'page' : undefined}>
                  <span className={cx(active ? 'text-accent-bright' : 'text-ink-3', v === 'dead' && 'text-danger')}>{VIEW_ICONS[v]}</span>
                  <span className="flex-1">{v === 'all' ? 'All links' : VIEW_LABELS[v]}</span>
                  <span className="text-2xs tabular-nums text-ink-3">{ws.counts[v] || ''}</span>
                </button>
              )
            })}
          </div>

          <div>
            <div className="flex items-center justify-between px-2.5 mb-1">
              <span className="text-2xs font-semibold uppercase tracking-wider text-ink-3">Collections</span>
              <IconButton label="New collection" size="sm" tooltipAlign="end" onClick={() => ws.openNewCollection(c => patchFilters({ collectionId: c.id, view: 'all' }))}>
                <Plus size={14} />
              </IconButton>
            </div>
            <div className="flex flex-col gap-0.5">
              {library.phase === 'loading' && [1, 2, 3].map(i => <Skeleton key={i} className="h-7 mx-2.5" />)}
              {library.collections.map(c => {
                const active = filters.collectionId === c.id
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => patchFilters({ collectionId: active ? null : c.id, view: 'all' })}
                    className={navItem(active, dropTarget === c.id ? '!bg-accent/25 ring-2 ring-accent/50' : '')}
                    aria-current={active ? 'page' : undefined}
                    {...dropProps(c.id)}
                  >
                    <CollectionDot color={c.color} />
                    <span className="flex-1 truncate">{c.name}</span>
                    <span className="text-2xs tabular-nums text-ink-3">{ws.colCounts.get(c.id) || ''}</span>
                  </button>
                )
              })}
              {(ws.colCounts.get(UNCATEGORIZED) ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => patchFilters({ collectionId: filters.collectionId === UNCATEGORIZED ? null : UNCATEGORIZED, view: 'all' })}
                  className={navItem(filters.collectionId === UNCATEGORIZED, dropTarget === UNCATEGORIZED ? '!bg-accent/25 ring-2 ring-accent/50' : '')}
                  {...dropProps(null)}
                >
                  <Inbox size={14} className="text-ink-3" />
                  <span className="flex-1">Unsorted</span>
                  <span className="text-2xs tabular-nums text-ink-3">{ws.colCounts.get(UNCATEGORIZED)}</span>
                </button>
              )}
              {library.phase === 'ready' && library.collections.length === 0 && (
                <button type="button" onClick={() => ws.openNewCollection()} className="flex items-center gap-2 h-8 px-2.5 text-sm text-ink-3 hover:text-accent-bright">
                  <FolderPlus size={14} /> Create your first collection
                </button>
              )}
            </div>
          </div>

          {ws.tags.length > 0 && (
            <div>
              <div className="px-2.5 mb-1.5 flex items-center justify-between">
                <span className="text-2xs font-semibold uppercase tracking-wider text-ink-3">Tags</span>
                <button type="button" onClick={() => ws.openSettings('tags')} className="text-2xs text-ink-3 hover:text-ink">Manage</button>
              </div>
              <div className="flex flex-wrap gap-1 px-1.5">
                {ws.tags.slice(0, 18).map(([t, n]) => {
                  const on = filters.tags.includes(t)
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => patchFilters({ tags: on ? filters.tags.filter(x => x !== t) : [...filters.tags, t] })}
                      className={cx(
                        'inline-flex items-center gap-1 h-6 px-2 rounded-full text-2xs font-medium transition-colors',
                        on ? 'bg-accent/15 text-accent-bright' : 'bg-surface-3/70 text-ink-2 hover:text-ink hover:bg-surface-3',
                      )}
                      title={`${n} links`}
                    >
                      #{t}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </nav>

        <div className="p-2 border-t border-line">
          <AccountMenu
            user={ws.user}
            theme={ws.theme}
            onTheme={ws.changeTheme}
            onSettings={() => ws.openSettings()}
            onShortcuts={() => ws.setShortcutsOpen(true)}
            onSignOut={ws.signOut}
            onSignIn={() => ws.openSettings('account')}
            trigger="row"
            align="start"
            side="top"
          />
        </div>
      </aside>

      {/* ── Main ── */}
      <main className="relative flex-1 min-w-0 flex flex-col bg-bg min-[900px]:my-2 min-[900px]:mr-2 min-[900px]:rounded-xl min-[900px]:border min-[900px]:border-line min-[900px]:shadow-1 overflow-hidden">
        <header className="flex flex-col gap-3 px-6 pt-5 pb-3 shrink-0">
          <div className="flex items-center gap-3">
            <IconButton label={sidebar ? 'Hide sidebar' : 'Show sidebar'} shortcut="[" tooltipAlign="start" onClick={() => setSidebar(s => !s)}>
              <PanelLeft size={17} />
            </IconButton>
            <div className="flex-1 min-w-0 flex items-baseline gap-2.5">
              {activeCollection && <CollectionDot color={activeCollection.color} className="!w-3 !h-3 self-center" />}
              <h1 className="font-display text-xl font-bold text-ink truncate">{heading}</h1>
              {library.phase === 'ready' && <span className="text-sm text-ink-3 tabular-nums shrink-0">{visible.length}</span>}
            </div>
            <SegmentedControl<'grid' | 'list'>
              label="Layout"
              size="sm"
              value={layout}
              onChange={v => setPrefs({ libraryLayout: v })}
              options={[
                { value: 'grid', label: <LayoutGrid size={14} aria-label="Grid" />, title: 'Grid' },
                { value: 'list', label: <List size={14} aria-label="List" />, title: 'List' },
              ]}
            />
          </div>
          {!isEmptyLibrary && (
            <div className="flex items-center gap-1.5">
              <SearchField
                ref={searchRef}
                value={filters.query}
                onChange={q => patchFilters({ query: q })}
                onKeyDown={e => { if (e.key === 'ArrowDown' && visible.length) { e.preventDefault(); setFocus(0); searchRef.current?.blur() } }}
                placeholder={`Search ${library.links.length} links by title, tag, site…`}
                aria-label="Search links"
                size="lg"
                className="flex-1 max-w-[560px]"
              />
              <FilterMenu filters={filters} onChange={patchFilters} tags={ws.tags} domains={ws.domains} deadCount={ws.counts.dead} />
              <SortMenu value={filters.sort} onChange={s => patchFilters({ sort: s })} />
              <div className="flex-1" />
              {visible.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<CheckSquare size={14} />}
                  onClick={() => (selected.size ? clearSelection() : setSelected(new Set(visible.map(l => l.id))))}
                >
                  {selected.size ? 'Deselect' : 'Select all'}
                </Button>
              )}
            </div>
          )}
          <div className="-mx-3"><ActiveFilterChips filters={filters} onChange={patchFilters} /></div>
        </header>

        <div className="flex-1 min-h-0 flex flex-col border-t border-line">
          {library.phase === 'loading' && (
            layout === 'grid'
              ? <div className="grid gap-4 p-6 grid-cols-[repeat(auto-fill,minmax(250px,1fr))]">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-[250px] !rounded-lg" />)}</div>
              : <LinkSkeleton count={8} />
          )}
          {library.phase === 'error' && (
            <EmptyState icon={<SearchX size={24} />} title="Couldn’t load your library" body={library.error} action={<Button variant="secondary" onClick={library.reload}>Try again</Button>} className="flex-1" />
          )}
          {isEmptyLibrary && (
            <EmptyState
              className="flex-1"
              icon={<BookOpen size={24} />}
              title="Nothing saved yet"
              body={<>Click the Linkverse icon on any page, press <Kbd>Alt</Kbd> <Kbd>⇧</Kbd> <Kbd>S</Kbd>, or right-click a link to start your library.</>}
            />
          )}
          {library.phase === 'ready' && !isEmptyLibrary && visible.length === 0 && (
            <EmptyState
              className="flex-1"
              icon={filters.view === 'unread' ? <Inbox size={24} /> : <SearchX size={24} />}
              title={filters.view === 'unread' && !hasFilters ? 'All caught up' : 'Nothing matches'}
              body={hasFilters ? 'Try another search or clear the filters.' : `No ${VIEW_LABELS[filters.view].toLowerCase()} links.`}
              action={hasFilters ? <Button variant="secondary" size="sm" onClick={ws.resetFilters}>Clear filters</Button> : undefined}
            />
          )}

          {library.phase === 'ready' && visible.length > 0 && layout === 'grid' && (
            <div ref={scroller} className="flex-1 overflow-y-auto">
              <div className="grid gap-4 p-6 grid-cols-[repeat(auto-fill,minmax(250px,1fr))]" role="feed" aria-label="Saved links">
                {shown.map((link, i) => (
                  <LinkItem
                    key={link.id}
                    link={link}
                    layout="card"
                    collection={link.collectionId ? library.collectionById.get(link.collectionId) : undefined}
                    collections={library.collections}
                    actions={actions}
                    compact={prefs.density === 'compact'}
                    focused={i === focus}
                    selectable
                    selected={selected.has(link.id)}
                    onToggleSelect={toggleSelect}
                    draggable
                  />
                ))}
              </div>
              {shown.length < visible.length && <div ref={sentinel} className="h-10" />}
            </div>
          )}
          {library.phase === 'ready' && visible.length > 0 && layout === 'list' && (
            <LinkList links={visible} focusedIndex={focus} renderItem={renderRow} estimate={prefs.density === 'compact' ? 46 : 72} className="flex-1 py-2" scrollRef={scroller} />
          )}
        </div>

        {/* ── Bulk action bar ── */}
        {selected.size > 0 && (
          <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 pl-4 pr-1.5 h-12 rounded-lg bg-surface-2 border border-line-strong shadow-3 animate-slide-up" role="toolbar" aria-label="Bulk actions">
            <span className="text-sm font-semibold text-ink mr-2 tabular-nums whitespace-nowrap">{selected.size} selected</span>
            <Popover
              width={220}
              side="top"
              trigger={p => <Button {...p} variant="ghost" size="sm" icon={<FolderInput size={14} />}>Move</Button>}
            >
              {close => (
                <>
                  <MenuLabel>Move {plural(selected.size, 'link')} to</MenuLabel>
                  <MenuItem icon={<Inbox size={14} />} onSelect={() => { close(); library.bulkPatch(selIds, { collectionId: null }, 'Moved to Unsorted') }}>No collection</MenuItem>
                  {library.collections.map(c => (
                    <MenuItem key={c.id} icon={<CollectionDot color={c.color} />} onSelect={() => { close(); library.bulkPatch(selIds, { collectionId: c.id }, `Moved to ${c.name}`) }}>{c.name}</MenuItem>
                  ))}
                </>
              )}
            </Popover>
            <BulkTag selLinks={selLinks} suggestions={ws.tagNames} onApply={(add) => {
              for (const l of selLinks) {
                const merged = [...new Set([...(l.tags ?? []), ...add])]
                if (merged.length !== (l.tags ?? []).length) library.patch(l.id, { tags: merged })
              }
            }} />
            <IconButton label="Pin" tooltipSide="top" onClick={() => library.bulkPatch(selIds, { pinned: !selLinks.every(l => l.pinned) }, selLinks.every(l => l.pinned) ? 'Unpinned' : 'Pinned')}>
              <Pin size={15} />
            </IconButton>
            <IconButton
              label={selLinks.some(isUnread) ? 'Mark read' : 'Mark unread'}
              tooltipSide="top"
              onClick={() => library.bulkPatch(selIds, { readAt: selLinks.some(isUnread) ? new Date().toISOString() : null })}
            >
              {selLinks.some(isUnread) ? <CircleCheck size={15} /> : <Circle size={15} />}
            </IconButton>
            <IconButton label="Archive" tooltipSide="top" onClick={() => { library.bulkPatch(selIds, { state: 'archived' }, `Archived ${plural(selIds.length, 'link')}`); clearSelection() }}>
              <Archive size={15} />
            </IconButton>
            <IconButton
              label="Open all in tabs"
              tooltipSide="top"
              onClick={() => { if (selLinks.length <= 20 || confirm(`Open ${selLinks.length} tabs?`)) selLinks.forEach(l => chrome.tabs.create({ url: l.url, active: false })) }}
            >
              <ExternalLink size={15} />
            </IconButton>
            <IconButton label="Delete" tone="danger" tooltipSide="top" onClick={() => { library.remove(selIds); clearSelection() }}>
              <Trash2 size={15} />
            </IconButton>
            <span className="w-px h-6 bg-line mx-1" />
            <IconButton label="Clear selection" tooltipSide="top" tooltipAlign="end" onClick={clearSelection}>
              <X size={15} />
            </IconButton>
          </div>
        )}
      </main>

      <WorkspaceDialogs ws={ws} surface="library" />
    </div>
  )
}

function BulkTag({ selLinks, suggestions, onApply }: { selLinks: Link[]; suggestions: string[]; onApply: (tags: string[]) => void }) {
  const [tags, setTags] = useState<string[]>([])
  return (
    <Popover
      width={280}
      side="top"
      role="dialog"
      onOpenChange={o => { if (!o) setTags([]) }}
      trigger={p => <Button {...p} variant="ghost" size="sm" icon={<Tag size={14} />}>Tag</Button>}
    >
      {close => (
        <div className="flex flex-col gap-2 p-1.5">
          <p className="text-2xs font-semibold uppercase tracking-wider text-ink-3 flex items-center gap-1"><Hash size={11} /> Add tags to {plural(selLinks.length, 'link')}</p>
          <TagInput value={tags} onChange={setTags} suggestions={suggestions} autoFocus onSubmit={() => { if (tags.length) { onApply(tags.map(toTag)); close() } }} />
          <Button size="sm" disabled={!tags.length} onClick={() => { onApply(tags.map(toTag)); close() }}>Add tags</Button>
        </div>
      )}
    </Popover>
  )
}
