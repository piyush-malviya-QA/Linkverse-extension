import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Link, Collection } from '../../types/interfaces'
import type { AnalysisResult } from '../../background/analyze'
import type { LinkPatch } from '../../shared/messages'
import { request, toErrorMessage } from '../lib/api'
import { plural } from '../lib/format'
import { useToast } from '../components/ui/Toast'

export type Phase = 'loading' | 'ready' | 'error'

const CACHE_KEY = (uid: string) => `lv_cache_${uid}`

/**
 * The user's library plus every mutation the UI performs. Mutations are
 * optimistic: local state updates first, the service worker is asked second,
 * and a failure rolls back with an error toast. Deletes are undoable.
 */
export function useLibrary(userId: string | null) {
  const [links, setLinks] = useState<Link[]>([])
  const [collections, setCollections] = useState<Collection[]>([])
  const [phase, setPhase] = useState<Phase>('loading')
  const [error, setError] = useState<string | null>(null)
  const toast = useToast()
  const linksRef = useRef(links)
  linksRef.current = links
  const loadSeq = useRef(0)

  // Paint instantly from the last session's list; the real load replaces it.
  useEffect(() => {
    if (!userId) return
    chrome.storage.session?.get(CACHE_KEY(userId)).then((res) => {
      const cached = res[CACHE_KEY(userId)] as { links: Link[]; collections: Collection[] } | undefined
      if (cached && loadSeq.current === 0) {
        setLinks(cached.links)
        setCollections(cached.collections)
        setPhase('ready')
      }
    }).catch(() => {})
  }, [userId])

  const reload = useCallback(async () => {
    const seq = ++loadSeq.current
    if (!userId) {
      setLinks([]); setCollections([]); setPhase('ready')
      return
    }
    try {
      const [l, c] = await Promise.all([
        request({ type: 'LIST_LINKS' }, 'LINKS_RESULT'),
        request({ type: 'LIST_COLLECTIONS' }, 'COLLECTIONS_RESULT'),
      ])
      if (seq !== loadSeq.current) return
      setLinks(l.links)
      setCollections(c.collections)
      setPhase('ready')
      setError(null)
      chrome.storage.session?.set({ [CACHE_KEY(userId)]: { links: l.links.slice(0, 300), collections: c.collections } }).catch(() => {})
    } catch (err) {
      if (seq !== loadSeq.current) return
      setError(toErrorMessage(err))
      setPhase(p => (p === 'ready' ? p : 'error'))
    }
  }, [userId])

  const replaceLinks = (updated: Link[]) => {
    const byId = new Map(updated.map(l => [l.id, l]))
    setLinks(xs => xs.map(l => byId.get(l.id) ?? l))
  }

  // ── Links ──

  const save = useCallback(async (result: AnalysisResult, tags: string[], collectionId: string | null) => {
    const resp = await request({ type: 'SAVE_LINK', result, tags, collectionId }, 'SAVE_RESULT')
    if (resp.link && !resp.duplicate) setLinks(xs => [resp.link!, ...xs.filter(l => l.id !== resp.link!.id)])
    return resp
  }, [])

  const patch = useCallback(async (id: string, p: LinkPatch, message?: string) => {
    const prev = linksRef.current.find(l => l.id === id)
    if (!prev) return
    const optimistic: Link = { ...prev }
    for (const [k, v] of Object.entries(p)) {
      if (v === undefined) continue
      if (v === null) delete (optimistic as unknown as Record<string, unknown>)[k]
      else (optimistic as unknown as Record<string, unknown>)[k] = v
    }
    replaceLinks([optimistic])
    try {
      const resp = await request({ type: 'PATCH_LINK', id, patch: p }, 'UPDATE_RESULT')
      replaceLinks([resp.link])
      if (message) toast({ message })
    } catch (err) {
      replaceLinks([prev])
      toast({ message: `Couldn’t update link — ${toErrorMessage(err)}`, tone: 'error' })
    }
  }, [toast])

  const bulkPatch = useCallback(async (ids: string[], p: LinkPatch, message?: string) => {
    const prev = linksRef.current.filter(l => ids.includes(l.id))
    replaceLinks(prev.map(l => ({ ...l, ...p, collectionId: 'collectionId' in p ? p.collectionId ?? undefined : l.collectionId } as Link)))
    try {
      const resp = await request({ type: 'BULK_PATCH_LINKS', ids, patch: p }, 'LINKS_UPDATED')
      replaceLinks(resp.links)
      if (message) toast({ message })
    } catch (err) {
      replaceLinks(prev)
      toast({ message: `Couldn’t update links — ${toErrorMessage(err)}`, tone: 'error' })
    }
  }, [toast])

  const restore = useCallback(async (removed: Link[]) => {
    setLinks(xs => [...removed, ...xs].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)))
    try {
      const resp = await request({ type: 'RESTORE_LINKS', ids: removed.map(l => l.id) }, 'LINKS_UPDATED')
      replaceLinks(resp.links)
    } catch (err) {
      toast({ message: `Couldn’t restore — ${toErrorMessage(err)}`, tone: 'error' })
      reload()
    }
  }, [toast, reload])

  const remove = useCallback(async (ids: string[]) => {
    const removed = linksRef.current.filter(l => ids.includes(l.id))
    if (!removed.length) return
    setLinks(xs => xs.filter(l => !ids.includes(l.id)))
    try {
      await request({ type: 'BULK_DELETE_LINKS', ids }, 'COUNT')
      toast({
        message: removed.length === 1 ? 'Link deleted' : `${plural(removed.length, 'link')} deleted`,
        action: { label: 'Undo', onClick: () => restore(removed) },
      })
    } catch (err) {
      setLinks(xs => [...removed, ...xs])
      toast({ message: `Couldn’t delete — ${toErrorMessage(err)}`, tone: 'error' })
    }
  }, [toast, restore])

  // ── Collections ──

  const sortCollections = (cs: Collection[]) =>
    [...cs].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name))

  const createCollection = useCallback(async (name: string): Promise<Collection> => {
    const resp = await request({ type: 'CREATE_COLLECTION', name }, 'COLLECTION_CREATED')
    setCollections(cs => sortCollections([...cs, resp.collection]))
    return resp.collection
  }, [])

  const renameCollection = useCallback(async (id: string, name: string) => {
    const resp = await request({ type: 'RENAME_COLLECTION', id, name }, 'COLLECTION_UPDATED')
    setCollections(cs => cs.map(c => (c.id === id ? resp.collection : c)))
  }, [])

  const recolorCollection = useCallback(async (id: string, color: string) => {
    setCollections(cs => cs.map(c => (c.id === id ? { ...c, color } : c)))
    await request({ type: 'SET_COLLECTION_COLOR', id, color }, 'COLLECTION_UPDATED').catch(() => reload())
  }, [reload])

  const reorderCollections = useCallback(async (ids: string[]) => {
    setCollections(cs => ids.map((id, i) => ({ ...cs.find(c => c.id === id)!, sortOrder: i })).filter(c => c.id))
    try {
      const resp = await request({ type: 'REORDER_COLLECTIONS', ids }, 'COLLECTIONS_RESULT')
      setCollections(resp.collections)
    } catch {
      reload()
    }
  }, [reload])

  const deleteCollection = useCallback(async (id: string) => {
    await request({ type: 'DELETE_COLLECTION', id }, 'COLLECTION_DELETED')
    setCollections(cs => cs.filter(c => c.id !== id))
    setLinks(xs => xs.map(l => (l.collectionId === id ? { ...l, collectionId: undefined } : l)))
  }, [])

  // ── Tags ──

  const renameTag = useCallback(async (oldName: string, newName: string) => {
    await request({ type: 'RENAME_TAG', oldName, newName }, 'TAG_UPDATED')
    await reload()
  }, [reload])

  const deleteTag = useCallback(async (name: string) => {
    await request({ type: 'DELETE_TAG', name }, 'TAG_UPDATED')
    await reload()
  }, [reload])

  const importLinks = useCallback(async (incoming: Link[]) => {
    const resp = await request({ type: 'IMPORT_LINKS', links: incoming }, 'COUNT')
    await reload()
    return resp.count
  }, [reload])

  const collectionById = useMemo(() => new Map(collections.map(c => [c.id, c])), [collections])

  return {
    links, collections, collectionById, phase, error, reload,
    save, patch, bulkPatch, remove, restore,
    createCollection, renameCollection, recolorCollection, reorderCollections, deleteCollection,
    renameTag, deleteTag, importLinks,
  }
}

export type Library = ReturnType<typeof useLibrary>
