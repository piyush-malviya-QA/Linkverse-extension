import React, { useEffect, useReducer, useCallback, useRef, useMemo } from 'react'
import type { AnalysisResult } from '../background/analyze'
import type { Link, Collection } from '../types/interfaces'
import type { SWMessage, SWResponse } from '../shared/messages'
import { Header } from './components/Header'
import { FilterBar } from './components/FilterBar'
import { LinkCard } from './components/LinkCard'
import { Toast } from './components/Toast'
import { EmptyState } from './components/EmptyState'
import { SaveModal } from './components/SaveModal'
import { PairingPanel } from './components/PairingPanel'
import type { SyncStatusResponse } from '../shared/messages'

type AppPhase = 'loading' | 'ready' | 'error'
type ModalPhase = 'hidden' | 'analyzing' | 'preview' | 'saving' | 'saved' | 'duplicate' | 'error'

interface State {
  phase: AppPhase
  links: Link[]
  collections: Collection[]
  activeCollection: string | null
  activeDomain: string | null
  activeTag: string | null
  searchQuery: string
  appError: string | null
  modalPhase: ModalPhase
  modalResult: AnalysisResult | null
  modalTags: string[]
  modalCollectionId: string | null
  modalError: string | null
  toastMessage: string | null
  toastType: 'success' | 'error'
  saving: boolean
  showPairing: boolean
  syncStatus: 'not_configured' | 'disconnected' | 'connecting' | 'syncing' | 'synced'
}

type Action =
  | { type: 'SET_LOADING' }
  | { type: 'SET_READY'; links: Link[]; collections: Collection[] }
  | { type: 'SET_ERROR'; message: string }
      | { type: 'SET_ACTIVE_COLLECTION'; id: string | null }
      | { type: 'SET_ACTIVE_DOMAIN'; domain: string | null }
      | { type: 'SET_ACTIVE_TAG'; tag: string | null }
      | { type: 'SET_SEARCH_QUERY'; query: string }
      | { type: 'SET_COLLECTIONS'; collections: Collection[] }
  | { type: 'OPEN_MODAL' }
  | { type: 'SET_MODAL_ANALYZING' }
  | { type: 'SET_MODAL_PREVIEW'; result: AnalysisResult }
  | { type: 'SET_MODAL_SAVING' }
  | { type: 'SET_MODAL_SAVED' }
  | { type: 'SET_MODAL_DUPLICATE' }
  | { type: 'SET_MODAL_ERROR'; message: string }
  | { type: 'CLOSE_MODAL' }
  | { type: 'SET_MODAL_TAGS'; tags: string[] }
  | { type: 'SET_MODAL_COLLECTION'; id: string | null }
  | { type: 'PREPEND_LINK'; link: Link }
  | { type: 'UPDATE_LINK'; id: string; tags: string[]; collectionId: string | null }
  | { type: 'REMOVE_LINK'; id: string }
  | { type: 'RESTORE_LINK'; link: Link }
  | { type: 'SHOW_TOAST'; message: string; toastType: 'success' | 'error' }
  | { type: 'DISMISS_TOAST' }
  | { type: 'TOGGLE_PAIRING'; show: boolean }
  | { type: 'SET_SYNC_STATUS'; status: State['syncStatus'] }

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'SET_LOADING':
      return { ...state, phase: 'loading' }
    case 'SET_READY':
      return { ...state, phase: 'ready', links: action.links, collections: action.collections }
    case 'SET_ERROR':
      return { ...state, phase: 'error', appError: action.message }
    case 'SET_ACTIVE_COLLECTION':
      return { ...state, activeCollection: action.id }
    case 'SET_ACTIVE_DOMAIN':
      return { ...state, activeDomain: action.domain }
    case 'SET_ACTIVE_TAG':
      return { ...state, activeTag: action.tag }
    case 'SET_COLLECTIONS':
      return { ...state, collections: action.collections }
    case 'SET_SEARCH_QUERY':
      return { ...state, searchQuery: action.query }
    case 'OPEN_MODAL':
      return { ...state, modalPhase: 'analyzing', modalResult: null, modalTags: [], modalCollectionId: null, modalError: null, saving: true }
    case 'SET_MODAL_PREVIEW':
      return { ...state, modalPhase: 'preview', modalResult: action.result }
    case 'SET_MODAL_SAVING':
      return { ...state, modalPhase: 'saving' }
    case 'SET_MODAL_SAVED':
      return { ...state, modalPhase: 'saved' }
    case 'SET_MODAL_DUPLICATE':
      return { ...state, modalPhase: 'duplicate' }
    case 'SET_MODAL_ERROR':
      return { ...state, modalPhase: 'error', modalError: action.message }
    case 'CLOSE_MODAL':
      return { ...state, modalPhase: 'hidden', modalResult: null, modalTags: [], modalCollectionId: null, modalError: null, saving: false }
    case 'SET_MODAL_TAGS':
      return { ...state, modalTags: action.tags }
    case 'SET_MODAL_COLLECTION':
      return { ...state, modalCollectionId: action.id }
    case 'PREPEND_LINK':
      return { ...state, links: [action.link, ...state.links] }
    case 'UPDATE_LINK':
      return {
        ...state,
        links: state.links.map(l =>
          l.id === action.id ? { ...l, tags: action.tags, collectionId: action.collectionId ?? undefined } : l
        ),
      }
    case 'REMOVE_LINK':
      return { ...state, links: state.links.filter(l => l.id !== action.id) }
    case 'RESTORE_LINK':
      return { ...state, links: [action.link, ...state.links].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )}
    case 'SHOW_TOAST':
      return { ...state, toastMessage: action.message, toastType: action.toastType }
    case 'DISMISS_TOAST':
      return { ...state, toastMessage: null }
    case 'TOGGLE_PAIRING':
      return { ...state, showPairing: action.show }
    case 'SET_SYNC_STATUS':
      return { ...state, syncStatus: action.status }
    default:
      return state
  }
}

const initialState: State = {
  phase: 'loading',
  links: [],
  collections: [],
  activeCollection: null,
  activeDomain: null,
  activeTag: null,
  searchQuery: '',
  appError: null,
  modalPhase: 'hidden',
  modalResult: null,
  modalTags: [],
  modalCollectionId: null,
  modalError: null,
  toastMessage: null,
  toastType: 'success',
  saving: false,
  showPairing: false,
  syncStatus: 'not_configured',
}

function toErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  if (err && typeof err === 'object' && 'message' in err) return String((err as { message: unknown }).message)
  return String(err)
}

function sendMessage(msg: SWMessage): Promise<SWResponse> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(msg, (response: SWResponse) => {
      if (chrome.runtime.lastError) return reject(chrome.runtime.lastError)
      resolve(response)
    })
  })
}

export default function App() {
  const [state, dispatch] = useReducer(reducer, initialState)
  const mountedRef = useRef(true)
  const savingRef = useRef(false)

  useEffect(() => {
    return () => { mountedRef.current = false }
  }, [])

  // Load links and collections on mount
  const init = useCallback(async () => {
    dispatch({ type: 'SET_LOADING' })
    try {
      const [linksResp, colsResp] = await Promise.all([
        sendMessage({ type: 'LIST_LINKS' }),
        sendMessage({ type: 'LIST_COLLECTIONS' }),
      ])

      if (!mountedRef.current) return
      const links = linksResp.type === 'LINKS_RESULT' ? linksResp.links : []
      const collections = colsResp.type === 'COLLECTIONS_RESULT' ? colsResp.collections : []
      dispatch({ type: 'SET_READY', links, collections })
    } catch (err) {
      if (!mountedRef.current) return
      dispatch({ type: 'SET_ERROR', message: toErrorMessage(err) })
    }
  }, [])

  useEffect(() => { init() }, [init])

  // Live sync: the offscreen document broadcasts LINKS_UPDATED whenever a remote
  // change lands; refresh the list when we hear it. (The connection itself is
  // kept alive in the offscreen document, so this works whether or not the
  // popup was the trigger.)
  useEffect(() => {
    const onMsg = (msg: { type?: string }) => {
      if (msg?.type !== 'LINKS_UPDATED') return
      Promise.all([
        sendMessage({ type: 'LIST_LINKS' }),
        sendMessage({ type: 'LIST_COLLECTIONS' }),
      ]).then(([linksResp, colsResp]) => {
        if (!mountedRef.current) return
        const links = linksResp.type === 'LINKS_RESULT' ? linksResp.links : []
        const collections = colsResp.type === 'COLLECTIONS_RESULT' ? colsResp.collections : []
        dispatch({ type: 'SET_READY', links, collections })
      }).catch(() => {})
    }
    chrome.runtime.onMessage.addListener(onMsg)
    return () => chrome.runtime.onMessage.removeListener(onMsg)
  }, [])

  // Check for pending save from context menu
  useEffect(() => {
    if (state.phase !== 'ready') return
    chrome.runtime.sendMessage({ type: 'GET_SYNC_STATUS' } satisfies SWMessage, (res: SyncStatusResponse) => {
      dispatch({ type: 'SET_SYNC_STATUS', status: res?.status ?? 'not_configured' })
    })
    chrome.storage.local.get('pendingSave').then((data) => {
      if (!mountedRef.current) return
      const pending = data.pendingSave as { result: AnalysisResult; tags: string[]; collectionId: string | null } | undefined
      if (!pending) return
      dispatch({ type: 'SET_MODAL_PREVIEW', result: pending.result })
      dispatch({ type: 'SET_MODAL_TAGS', tags: pending.tags })
      dispatch({ type: 'SET_MODAL_COLLECTION', id: pending.collectionId })
      // Clear badge
      chrome.action.setBadgeText({ text: '' })
    })
  }, [state.phase])

  // ── Save flow ──
  const handleOpenSave = useCallback(async () => {
    dispatch({ type: 'OPEN_MODAL' })

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (!tab?.id || !tab.url) {
        if (!mountedRef.current) return
        dispatch({ type: 'SET_MODAL_ERROR', message: 'Cannot access current page.' })
        return
      }

      const resp = await sendMessage({
        type: 'ANALYZE_TAB',
        tabId: tab.id,
        tabUrl: tab.url,
        tabTitle: tab.title ?? '',
      })

      if (!mountedRef.current) return
      if (resp.type === 'ANALYSIS_RESULT') {
        dispatch({ type: 'SET_MODAL_PREVIEW', result: resp.result })
      } else if (resp.type === 'ERROR') {
        dispatch({ type: 'SET_MODAL_ERROR', message: resp.message })
      }
    } catch (err) {
      if (!mountedRef.current) return
      dispatch({ type: 'SET_MODAL_ERROR', message: toErrorMessage(err) })
    }
  }, [])

  const handleSave = useCallback(async () => {
    if (state.modalPhase !== 'preview' || !state.modalResult || savingRef.current) return
    savingRef.current = true
    dispatch({ type: 'SET_MODAL_SAVING' })

    try {
      const resp = await sendMessage({
        type: 'SAVE_LINK',
        result: state.modalResult,
        tags: state.modalTags,
        collectionId: state.modalCollectionId,
      })

      if (!mountedRef.current) return
      // Clear pending save from storage
      chrome.storage.local.remove('pendingSave')
      if (resp.type === 'SAVE_RESULT') {
        if (resp.duplicate) {
          dispatch({ type: 'SHOW_TOAST', message: 'Link already saved', toastType: 'error' })
        } else {
          if (resp.link) {
            dispatch({ type: 'PREPEND_LINK', link: resp.link })
          }
          dispatch({ type: 'SHOW_TOAST', message: 'Link saved', toastType: 'success' })
        }
        dispatch({ type: 'CLOSE_MODAL' })
      } else if (resp.type === 'ERROR') {
        dispatch({ type: 'SET_MODAL_ERROR', message: resp.message })
      }
    } catch (err) {
      if (!mountedRef.current) return
      dispatch({ type: 'SET_MODAL_ERROR', message: toErrorMessage(err) })
    } finally {
      savingRef.current = false
    }
  }, [state.modalPhase, state.modalResult, state.modalTags, state.modalCollectionId])

  // ── Edit flow ──
  const handleUpdate = useCallback(async (id: string, tags: string[], collectionId: string | null) => {
    const prev = state.links.find(l => l.id === id)
    dispatch({ type: 'UPDATE_LINK', id, tags, collectionId })
    try {
      const resp = await sendMessage({ type: 'UPDATE_LINK', id, tags, collectionId })
      if (!mountedRef.current) return
      if (resp.type === 'UPDATE_RESULT') {
        dispatch({ type: 'UPDATE_LINK', id, tags: resp.link.tags ?? [], collectionId: resp.link.collectionId ?? null })
      } else if (resp.type === 'ERROR') {
        if (prev) dispatch({ type: 'UPDATE_LINK', id, tags: prev.tags ?? [], collectionId: prev.collectionId ?? null })
        dispatch({ type: 'SHOW_TOAST', message: 'Failed to update link', toastType: 'error' })
      }
    } catch {
      if (prev) dispatch({ type: 'UPDATE_LINK', id, tags: prev.tags ?? [], collectionId: prev.collectionId ?? null })
      dispatch({ type: 'SHOW_TOAST', message: 'Failed to update link', toastType: 'error' })
    }
  }, [state.links])

  // ── Delete flow ──
  const handleDelete = useCallback(async (id: string) => {
    const removed = state.links.find(l => l.id === id)
    dispatch({ type: 'REMOVE_LINK', id })
    try {
      const resp = await sendMessage({ type: 'DELETE_LINK', id })
      if (!mountedRef.current) return
      if (resp.type === 'DELETE_RESULT' && resp.success) {
        dispatch({ type: 'SHOW_TOAST', message: 'Link removed', toastType: 'success' })
      } else {
        if (removed) dispatch({ type: 'RESTORE_LINK', link: removed })
        dispatch({ type: 'SHOW_TOAST', message: 'Failed to delete link', toastType: 'error' })
      }
    } catch {
      if (removed) dispatch({ type: 'RESTORE_LINK', link: removed })
      dispatch({ type: 'SHOW_TOAST', message: 'Failed to delete link', toastType: 'error' })
    }
  }, [state.links])

  // ── Extract unique domains and tags for filters ──
  const allDomains = useMemo(() => {
    const set = new Set(state.links.map(l => l.domain))
    return [...set].sort()
  }, [state.links])

  const allTags = useMemo(() => {
    const set = new Set<string>()
    state.links.forEach(l => (l.tags ?? []).forEach(t => set.add(t)))
    return [...set].sort()
  }, [state.links])

  // ── Filter links ──
  const filteredLinks = useMemo(() =>
    state.links.filter(link => {
      if (state.activeCollection && link.collectionId !== state.activeCollection) return false
      if (state.activeDomain && link.domain !== state.activeDomain) return false
      if (state.activeTag && !(link.tags ?? []).includes(state.activeTag)) return false
      if (state.searchQuery) {
        const q = state.searchQuery.toLowerCase()
        const haystack = [
          link.title,
          link.description,
          link.domain,
          link.url,
          ...(link.tags ?? []),
        ].join(' ').toLowerCase()
        if (!haystack.includes(q)) return false
      }
      return true
    })
  , [state.links, state.activeCollection, state.activeDomain, state.activeTag, state.searchQuery])

  // ── Render ──
  if (state.phase === 'error') {
    return (
      <div className="p-4 text-center">
        <p className="text-sm font-medium text-danger">Something went wrong</p>
        <p className="text-xs text-muted mt-1 mb-3">{state.appError}</p>
        <button
          onClick={init}
          className="text-xs text-accent hover:underline"
        >
          Try again
        </button>
      </div>
    )
  }

  const showEmpty = state.phase === 'ready' && state.links.length === 0
  const showNoResults = state.phase === 'ready' && state.links.length > 0 && filteredLinks.length === 0

  return (
    <div className="flex flex-col h-screen w-full max-w-2xl mx-auto" style={{ background: '#0D0B14' }}>
      <div className="flex items-center shrink-0">
        <div className="flex-1 min-w-0">
          <Header
            onSave={handleOpenSave}
            saving={state.saving}
            collections={state.collections}
            onCreateCollection={(col) => {
              const updated = [...state.collections, col].sort(
                (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name)
              )
              dispatch({ type: 'SET_COLLECTIONS', collections: updated })
            }}
          />
        </div>
        <button
          onClick={() => dispatch({ type: 'TOGGLE_PAIRING', show: true })}
          title={state.syncStatus === 'synced' ? 'Sync active' : state.syncStatus === 'not_configured' ? 'Set up sync' : 'Sync status'}
          style={{
            background: 'none', border: 'none', cursor: 'pointer', padding: '4px',
            color: state.syncStatus === 'synced' ? '#34D399' : state.syncStatus === 'not_configured' ? '#615A7C' : '#FBBF24',
            fontSize: '16px', lineHeight: 1,
          }}
        >
          {state.syncStatus === 'synced' ? '⚡' : state.syncStatus === 'not_configured' ? '⊕' : '↻'}
        </button>
      </div>
      {state.showPairing && (
        <PairingPanel onClose={() => dispatch({ type: 'TOGGLE_PAIRING', show: false })} />
      )}

      {!showEmpty && (
        <FilterBar
          searchQuery={state.searchQuery}
          onSearchChange={(q) => dispatch({ type: 'SET_SEARCH_QUERY', query: q })}
          domains={allDomains}
          activeDomain={state.activeDomain}
          onDomainChange={(d) => dispatch({ type: 'SET_ACTIVE_DOMAIN', domain: d })}
          tags={allTags}
          activeTag={state.activeTag}
          onTagChange={(t) => dispatch({ type: 'SET_ACTIVE_TAG', tag: t })}
          collections={state.collections}
          activeCollection={state.activeCollection}
          onCollectionChange={(id) => dispatch({ type: 'SET_ACTIVE_COLLECTION', id })}
        />
      )}

      <div className="flex-1 overflow-y-auto px-4 pb-4 min-h-0">
        {state.phase === 'loading' && (
          <div className="flex flex-col gap-3 py-4">
            {[1, 2, 3].map(i => (
              <div key={i} className="p-4 bg-canvas border border-line rounded-lg animate-pulse">
                <div className="h-4 bg-panel rounded w-3/4 mb-3" />
                <div className="h-3 bg-panel rounded w-1/3" />
              </div>
            ))}
          </div>
        )}

        {showEmpty && <EmptyState onSave={handleOpenSave} />}

        {showNoResults && (
          <div className="py-10 text-center">
            <p className="text-sm text-muted">No links match your search</p>
            <button
              onClick={() => {
                dispatch({ type: 'SET_SEARCH_QUERY', query: '' })
                dispatch({ type: 'SET_ACTIVE_COLLECTION', id: null })
                dispatch({ type: 'SET_ACTIVE_DOMAIN', domain: null })
                dispatch({ type: 'SET_ACTIVE_TAG', tag: null })
              }}
              className="text-sm text-accent mt-2 hover:underline"
            >
              Clear filters
            </button>
          </div>
        )}

        {!showEmpty && filteredLinks.length > 0 && (
          <div className="flex flex-col gap-3 pt-2">
            {filteredLinks.map(link => (
              <LinkCard
                key={link.id}
                link={link}
                collections={state.collections}
                onUpdate={handleUpdate}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}
      </div>

      {state.modalPhase !== 'hidden' && (
        <SaveModal
          phase={state.modalPhase}
          result={state.modalResult}
          tags={state.modalTags}
          collectionId={state.modalCollectionId}
          collections={state.collections}
          error={state.modalError}
          onTagsChange={(tags) => dispatch({ type: 'SET_MODAL_TAGS', tags })}
          onCollectionChange={(id) => dispatch({ type: 'SET_MODAL_COLLECTION', id })}
          onSave={handleSave}
          onClose={() => {
            chrome.storage.local.remove('pendingSave')
            dispatch({ type: 'CLOSE_MODAL' })
          }}
        />
      )}

      {state.toastMessage && (
        <Toast
          message={state.toastMessage}
          type={state.toastType}
          onDismiss={() => dispatch({ type: 'DISMISS_TOAST' })}
        />
      )}
    </div>
  )
}
