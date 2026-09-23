import React, { useCallback, useEffect, useRef, useState } from 'react'
import { BookmarkCheck, BookmarkPlus, Globe, Pencil, Pin, PinOff, RotateCw, TriangleAlert, X, MousePointerClick } from 'lucide-react'
import type { AnalysisResult } from '../../background/analyze'
import type { Link, Collection } from '../../types/interfaces'
import { request, toErrorMessage } from '../lib/api'
import { relativeTime } from '../lib/format'
import type { Library } from '../state/useLibrary'
import { Button, IconButton } from './ui/Button'
import { Favicon } from './ui/Favicon'
import { Skeleton } from './ui/Skeleton'
import { Kbd } from './ui/Kbd'
import { TagInput } from './TagInput'
import { CollectionSelect, CollectionDot } from './CollectionSelect'
import { useToast } from './ui/Toast'
import { cx } from './ui/cx'

type State =
  | { kind: 'loading' }
  | { kind: 'unsupported' }
  | { kind: 'idle'; tab: chrome.tabs.Tab }
  | { kind: 'analyzing'; tab: chrome.tabs.Tab }
  | { kind: 'preview'; result: AnalysisResult; source: 'tab' | 'context' }
  | { kind: 'saved'; link: Link; justSaved: boolean }
  | { kind: 'error'; message: string }
  | { kind: 'dismissed' }

interface PendingSave { result: AnalysisResult; tags: string[]; collectionId: string | null }

const isSaveable = (url?: string) => !!url && /^https?:\/\//i.test(url)

/** Resolves what the popup should offer for the active tab. */
function useCurrentPage(enabled: boolean, defaultCollectionId: string | null) {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [tags, setTags] = useState<string[]>([])
  const [collectionId, setCollectionId] = useState<string | null>(null)
  const seeded = useRef(false)

  const resolve = useCallback(async () => {
    setState({ kind: 'loading' })
    setTags([])
    setCollectionId(null)
    seeded.current = false
    try {
      // A right-click save waiting for confirmation takes priority.
      const { pendingSave } = await chrome.storage.local.get('pendingSave')
      const pending = pendingSave as PendingSave | undefined
      if (pending?.result) {
        chrome.action.setBadgeText({ text: '' })
        setTags(pending.tags ?? [])
        setCollectionId(pending.collectionId ?? null)
        setState({ kind: 'preview', result: pending.result, source: 'context' })
        return
      }

      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (!tab?.id || !isSaveable(tab.url)) { setState({ kind: 'unsupported' }); return }

      const found = await request({ type: 'FIND_LINK_BY_URL', url: tab.url! }, 'LINK_LOOKUP')
      if (found.link) { setState({ kind: 'saved', link: found.link, justSaved: false }); return }

      // Don't auto-analyze/preview the save form — wait for an explicit Save click.
      setState({ kind: 'idle', tab })
    } catch (err) {
      setState({ kind: 'error', message: toErrorMessage(err) })
    }
  }, [])

  const beginSave = useCallback(async (tab: chrome.tabs.Tab) => {
    if (!tab.id || !tab.url) return
    setState({ kind: 'analyzing', tab })
    try {
      const resp = await request({ type: 'ANALYZE_TAB', tabId: tab.id, tabUrl: tab.url, tabTitle: tab.title ?? '' }, 'ANALYSIS_RESULT')
      // Redirects/cleaning can map to a URL that *is* saved.
      const again = await request({ type: 'FIND_LINK_BY_URL', url: resp.result.resolvedUrl || resp.result.cleanedUrl }, 'LINK_LOOKUP')
      if (again.link) { setState({ kind: 'saved', link: again.link, justSaved: false }); return }
      setState({ kind: 'preview', result: resp.result, source: 'tab' })
    } catch (err) {
      setState({ kind: 'error', message: toErrorMessage(err) })
    }
  }, [])

  useEffect(() => { if (enabled) resolve() }, [enabled, resolve])

  // Seed the collection with the user's default once prefs are known.
  useEffect(() => {
    if (seeded.current || state.kind !== 'preview' || state.source !== 'tab') return
    seeded.current = true
    setCollectionId(defaultCollectionId)
  }, [state, defaultCollectionId])

  return { state, setState, tags, setTags, collectionId, setCollectionId, retry: resolve, beginSave }
}

interface Props {
  enabled: boolean
  library: Library
  collections: Collection[]
  tagSuggestions: string[]
  defaultCollectionId: string | null
  onEdit: (link: Link) => void
  saveRef: React.MutableRefObject<(() => void) | null>
}

export function CurrentPage({ enabled, library, collections, tagSuggestions, defaultCollectionId, onEdit, saveRef }: Props) {
  const { state, setState, tags, setTags, collectionId, setCollectionId, retry, beginSave } = useCurrentPage(enabled, defaultCollectionId)
  const [saving, setSaving] = useState(false)
  const toast = useToast()

  // Keep the saved card in step with edits made elsewhere (pin, edit sheet…).
  const savedId = state.kind === 'saved' ? state.link.id : null
  const liveSaved = savedId ? library.links.find(l => l.id === savedId) : undefined
  useEffect(() => {
    if (state.kind === 'saved' && library.phase === 'ready' && !liveSaved && !saving) {
      // Deleted from the list → offer to save again.
      retry()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveSaved, library.phase])

  const save = useCallback(async () => {
    if (state.kind !== 'preview' || saving) return
    setSaving(true)
    try {
      const resp = await library.save(state.result, tags, collectionId)
      chrome.storage.local.remove('pendingSave')
      // Get out of the way once saved: the link now heads the list below, and
      // the toast offers a shortcut to edit it.
      setState({ kind: 'dismissed' })
      const link = resp.link
      toast({
        message: resp.duplicate ? 'Already in your library' : 'Saved to Linkverse',
        tone: resp.duplicate ? 'info' : 'success',
        action: link ? { label: 'Edit', onClick: () => onEdit(link) } : undefined,
      })
    } catch (err) {
      toast({ message: `Couldn’t save — ${toErrorMessage(err)}`, tone: 'error' })
    } finally {
      setSaving(false)
    }
  }, [state, saving, library, tags, collectionId, setState, toast, onEdit])

  saveRef.current = state.kind === 'preview' ? save : state.kind === 'idle' ? () => beginSave(state.tab) : null

  if (state.kind === 'dismissed') return null

  const shell = (children: React.ReactNode, className?: string) => (
    <section aria-label="Current page" className={cx('mx-3 mt-3 rounded-lg border bg-surface shadow-1 animate-fade-in', className)}>
      {children}
    </section>
  )

  if (state.kind === 'loading') {
    return shell(
      <div className="flex items-center gap-3 p-3" aria-busy="true">
        <Skeleton className="w-11 h-11 !rounded-sm" />
        <div className="flex-1 flex flex-col gap-2">
          <Skeleton className="h-3.5 w-4/5" />
          <Skeleton className="h-3 w-2/5" />
        </div>
      </div>,
      'border-line',
    )
  }

  if (state.kind === 'unsupported') {
    return shell(
      <div className="flex items-center gap-2.5 px-3 py-2.5 text-xs text-ink-2">
        <Globe size={15} className="text-ink-3 shrink-0" />
        <span className="flex-1">Open a web page to save it here. Right-click any link to save it directly.</span>
      </div>,
      'border-dashed border-line-strong bg-transparent shadow-none',
    )
  }

  if (state.kind === 'idle') {
    const { tab } = state
    return shell(
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <Globe size={15} className="text-ink-3 shrink-0" />
        <span className="flex-1 text-xs text-ink-2 truncate">Save this page to your library</span>
        <IconButton label="Dismiss" size="sm" onClick={() => setState({ kind: 'dismissed' })}>
          <X size={14} />
        </IconButton>
        <Button size="sm" icon={<BookmarkPlus size={14} />} onClick={() => beginSave(tab)}>
          Save
        </Button>
      </div>,
      'border-line',
    )
  }

  if (state.kind === 'analyzing') {
    return shell(
      <div className="flex items-center gap-3 p-3" aria-busy="true">
        <Skeleton className="w-11 h-11 !rounded-sm" />
        <div className="flex-1 flex flex-col gap-2">
          <Skeleton className="h-3.5 w-4/5" />
          <Skeleton className="h-3 w-2/5" />
        </div>
      </div>,
      'border-line',
    )
  }

  if (state.kind === 'error') {
    return shell(
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <TriangleAlert size={15} className="text-danger shrink-0" />
        <span className="flex-1 text-xs text-ink-2 truncate" title={state.message}>Couldn’t read this page.</span>
        <Button size="sm" variant="secondary" icon={<RotateCw size={12} />} onClick={retry}>Retry</Button>
      </div>,
      'border-line',
    )
  }

  if (state.kind === 'saved') {
    const link = liveSaved ?? state.link
    const col = collections.find(c => c.id === link.collectionId)
    return shell(
      <div className="flex items-center gap-3 p-2.5 pr-2">
        <div className="relative">
          <Favicon domain={link.domain} favicon={link.favicon} image={link.image} size={40} />
          <span className={cx('absolute -bottom-1 -right-1 w-[18px] h-[18px] rounded-full bg-ok text-on-accent flex items-center justify-center ring-2 ring-surface', state.justSaved && 'animate-pop')}>
            <BookmarkCheck size={11} strokeWidth={2.5} />
          </span>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-ink truncate">{link.title}</p>
          <p className="text-2xs text-ink-3 flex items-center gap-1.5 mt-0.5 min-w-0">
            <span className="text-ok font-semibold shrink-0">{state.justSaved ? 'Saved just now' : `Saved ${relativeTime(link.createdAt)}`}</span>
            {col && (<><span aria-hidden>·</span><CollectionDot color={col.color} className="!w-2 !h-2" /><span className="truncate">{col.name}</span></>)}
            {!!link.tags?.length && <><span aria-hidden>·</span><span className="truncate">#{link.tags.join(' #')}</span></>}
          </p>
        </div>
        <IconButton label={link.pinned ? 'Unpin' : 'Pin'} size="sm" active={link.pinned} onClick={() => library.patch(link.id, { pinned: !link.pinned })}>
          {link.pinned ? <PinOff size={14} /> : <Pin size={14} />}
        </IconButton>
        <IconButton label="Edit details" size="sm" tooltipAlign="end" onClick={() => onEdit(link)}>
          <Pencil size={14} />
        </IconButton>
      </div>,
      'border-ok/30',
    )
  }

  // preview
  const r = state.result
  const warn = r.status === 'dead' ? 'This page looks broken (404/5xx).' : r.isAuthGated ? 'This page needs a login to view.' : null
  return shell(
    <form onSubmit={e => { e.preventDefault(); save() }} className="flex flex-col gap-2.5 p-2.5">
      <div className="flex items-center gap-2.5">
        <Favicon domain={r.domain} favicon={r.favicon} image={r.image} size={40} />
        <div className="flex-1 min-w-0">
          <p className="text-2xs text-ink-3 flex items-center gap-1">
            {state.source === 'context' && <MousePointerClick size={11} className="text-accent-bright shrink-0" />}
            <span className="truncate">{state.source === 'context' ? 'Right-clicked link · ' : ''}{r.platform || r.domain}</span>
          </p>
          <p className="text-sm font-semibold text-ink leading-snug line-clamp-2" title={r.title}>{r.title}</p>
        </div>
        <IconButton
          label="Discard"
          size="sm"
          tooltipAlign="end"
          onClick={() => {
            if (state.source === 'context') { chrome.storage.local.remove('pendingSave'); retry() }
            else setState({ kind: 'dismissed' })
          }}
        >
          <X size={14} />
        </IconButton>
        <Button type="submit" loading={saving} icon={<BookmarkPlus size={15} />} className="shrink-0 !h-9 !px-3.5 !font-semibold">
          Save
          <Kbd tone="inverse" className="!bg-on-accent/20 !text-on-accent">↵</Kbd>
        </Button>
      </div>
      {warn && (
        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-sm bg-warn/10 text-warn text-2xs font-medium">
          <TriangleAlert size={12} className="shrink-0" /> {warn}
        </div>
      )}
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <TagInput value={tags} onChange={setTags} suggestions={tagSuggestions} onSubmit={save} placeholder="Tags…" />
        </div>
        <CollectionSelect
          collections={collections}
          value={collectionId}
          onChange={setCollectionId}
          onCreate={library.createCollection}
          align="end"
          className="!w-[138px]"
        />
      </div>
    </form>,
    'border-accent/35 shadow-glow',
  )
}
