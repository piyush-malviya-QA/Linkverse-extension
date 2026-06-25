# Popup Library Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the extension popup from a single-purpose save tool into a full-featured link library with save-modal flow, search, collection filtering, inline editing, and delete.

**Architecture:** React useReducer in App.tsx manages global state (links list, collections, search/filter, modal). Save flow uses a modal overlay. New components: Header, SearchBar, CollectionChips, LinkCard, Toast, EmptyState, SaveModal. Existing PreviewCard, TagInput, CollectionPicker are reused in the modal. Three new message types (LIST_LINKS, DELETE_LINK, UPDATE_LINK) added to SW↔popup protocol with corresponding DB functions.

**Tech Stack:** React 19, TypeScript, Tailwind CSS, Chrome Extension MV3, Yjs + IndexedDB (existing), CRXJS + Vite

---

### Task 1: Extend message protocol (`messages.ts`)

**Files:**
- Modify: `src/shared/messages.ts`

- [ ] **Step 1: Add new message types to `src/shared/messages.ts`**

Replace the entire file with:

```ts
import type { AnalysisResult } from '../background/analyze'
import type { Link, Collection } from '../types/interfaces'

// ── Popup → SW ───────────────────────────────────────────────────────────────

export interface AnalyzeTabMessage {
  type: 'ANALYZE_TAB'
  tabId: number
  tabUrl: string
  tabTitle: string
}

export interface SaveLinkMessage {
  type: 'SAVE_LINK'
  result: AnalysisResult
  tags: string[]
  collectionId: string | null
}

export interface ListCollectionsMessage {
  type: 'LIST_COLLECTIONS'
}

export interface ListLinksMessage {
  type: 'LIST_LINKS'
}

export interface DeleteLinkMessage {
  type: 'DELETE_LINK'
  id: string
}

export interface UpdateLinkMessage {
  type: 'UPDATE_LINK'
  id: string
  tags: string[]
  collectionId: string | null
}

export type SWMessage =
  | AnalyzeTabMessage
  | SaveLinkMessage
  | ListCollectionsMessage
  | ListLinksMessage
  | DeleteLinkMessage
  | UpdateLinkMessage

// ── SW → Popup ───────────────────────────────────────────────────────────────

export interface AnalysisResponse {
  type: 'ANALYSIS_RESULT'
  result: AnalysisResult
}

export interface SaveResponse {
  type: 'SAVE_RESULT'
  saved: boolean
  duplicate: boolean
  link: Link | null
}

export interface CollectionsResponse {
  type: 'COLLECTIONS_RESULT'
  collections: Collection[]
}

export interface LinksResponse {
  type: 'LINKS_RESULT'
  links: Link[]
}

export interface DeleteResponse {
  type: 'DELETE_RESULT'
  success: boolean
}

export interface UpdateResponse {
  type: 'UPDATE_RESULT'
  link: Link
}

export interface ErrorResponse {
  type: 'ERROR'
  message: string
}

export type SWResponse =
  | AnalysisResponse
  | SaveResponse
  | CollectionsResponse
  | LinksResponse
  | DeleteResponse
  | UpdateResponse
  | ErrorResponse
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: No errors from `messages.ts`

---

### Task 2: Add DB functions (`db.ts`)

**Files:**
- Modify: `src/background/db.ts`

- [ ] **Step 1: Add `listLinks`, `deleteLink`, `updateLink` to `src/background/db.ts`**

Replace the entire file with:

```ts
import { links, collections, waitForReady } from './ydoc'
import type { Link, Collection } from '../types/interfaces'

/** Save a link. If url or originalUrl already exists, return the existing record unchanged. */
export async function saveLink(link: Link, tags: string[]): Promise<Link> {
  await waitForReady()

  const existing = await findByUrl(link.url)
    ?? (link.originalUrl ? await findByUrl(link.originalUrl) : null)

  if (existing) return existing

  if (!link.id) throw new Error('saveLink: link.id is required')
  const record: Link = { ...link, tags: tags.length ? tags : link.tags }
  links.set(record.id, record)
  return record
}

/** Find a link by exact URL or originalUrl. Returns null if not found. */
export async function findByUrl(url: string): Promise<Link | null> {
  await waitForReady()
  for (const link of links.values()) {
    if (link.url === url || link.originalUrl === url) return link
  }
  return null
}

/** List all links, sorted by createdAt descending (newest first). */
export async function listLinks(): Promise<Link[]> {
  await waitForReady()
  return [...links.values()].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  )
}

/** Delete a link by id. Returns true if it existed. */
export async function deleteLink(id: string): Promise<boolean> {
  await waitForReady()
  const existed = links.has(id)
  if (existed) links.delete(id)
  return existed
}

/** Update tags and/or collectionId on an existing link. Returns the updated link. */
export async function updateLink(
  id: string,
  fields: { tags?: string[]; collectionId?: string | null }
): Promise<Link> {
  await waitForReady()
  const existing = links.get(id)
  if (!existing) throw new Error(`Link not found: ${id}`)

  const updated: Link = { ...existing }
  if (fields.tags !== undefined) updated.tags = fields.tags
  if (fields.collectionId !== undefined) updated.collectionId = fields.collectionId ?? undefined

  links.set(id, updated)
  return updated
}

/** List all collections, sorted by sortOrder then name. */
export async function listCollections(): Promise<Collection[]> {
  await waitForReady()
  return [...collections.values()].sort(
    (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name)
  )
}

/** Save or update a collection. */
export async function saveCollection(collection: Collection): Promise<void> {
  await waitForReady()
  collections.set(collection.id, collection)
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: No errors from `db.ts`

---

### Task 3: Add SW message handlers (`background/index.ts`)

**Files:**
- Modify: `src/background/index.ts`

- [ ] **Step 1: Update imports and add new handlers**

In `src/background/index.ts`, replace lines 1-5 (imports) with:

```ts
import { saveLink, listLinks, deleteLink, updateLink, listCollections } from './db'
import { installUnfurlRules } from './unfurlPolicy'
import { extractMetaFromDom, DomMetadata } from './domExtractor'
import { analyzeActiveTab, analyzeRemoteUrl } from './analyze'
import type { SWMessage, SWResponse } from '../shared/messages'
```

Then in the `handleMessage` function, add these cases after the `LIST_COLLECTIONS` case:

```ts
    case 'LIST_LINKS': {
      const l = await listLinks()
      return { type: 'LINKS_RESULT', links: l }
    }

    case 'DELETE_LINK': {
      await deleteLink(message.id)
      return { type: 'DELETE_RESULT', success: true }
    }

    case 'UPDATE_LINK': {
      const updated = await updateLink(message.id, {
        tags: message.tags,
        collectionId: message.collectionId,
      })
      return { type: 'UPDATE_RESULT', link: updated }
    }
```

The full `handleMessage` function should look like:

```ts
async function handleMessage(message: SWMessage): Promise<SWResponse> {
  switch (message.type) {
    case 'ANALYZE_TAB': {
      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: message.tabId },
          func: extractMetaFromDom,
        }).catch(() => null)

        const domMetaResult = results?.[0]
        if (domMetaResult?.result) {
          const result = await analyzeActiveTab(domMetaResult.result as DomMetadata, message.tabUrl)
          return { type: 'ANALYSIS_RESULT', result }
        }

        const result = await analyzeRemoteUrl(message.tabUrl)
        if (result.title === 'Link' && message.tabTitle) result.title = message.tabTitle
        return { type: 'ANALYSIS_RESULT', result }
      } catch (err) {
        return { type: 'ERROR', message: String(err) }
      }
    }

    case 'SAVE_LINK': {
      try {
        const { result, tags, collectionId } = message
        const link = {
          id: crypto.randomUUID(),
          url: result.resolvedUrl || result.cleanedUrl,
          originalUrl: result.isShortened ? result.originalUrl : undefined,
          title: result.title,
          description: result.description,
          domain: result.domain,
          platform: result.platform,
          image: result.image,
          favicon: result.favicon,
          author: result.author,
          status: result.status,
          errorDetail: result.errorDetail,
          tags,
          collectionId: collectionId ?? undefined,
          createdAt: new Date().toISOString(),
          state: 'unread' as const,
        }
        const saved = await saveLink(link, tags)
        const isDuplicate = saved.id !== link.id
        return { type: 'SAVE_RESULT', saved: !isDuplicate, duplicate: isDuplicate, link: saved }
      } catch (err) {
        return { type: 'ERROR', message: String(err) }
      }
    }

    case 'LIST_COLLECTIONS': {
      const cols = await listCollections()
      return { type: 'COLLECTIONS_RESULT', collections: cols }
    }

    case 'LIST_LINKS': {
      const l = await listLinks()
      return { type: 'LINKS_RESULT', links: l }
    }

    case 'DELETE_LINK': {
      await deleteLink(message.id)
      return { type: 'DELETE_RESULT', success: true }
    }

    case 'UPDATE_LINK': {
      const updated = await updateLink(message.id, {
        tags: message.tags,
        collectionId: message.collectionId,
      })
      return { type: 'UPDATE_RESULT', link: updated }
    }

    default:
      return { type: 'ERROR', message: 'Unknown message type' }
  }
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: No errors

---

### Task 4: Add danger color to Tailwind config

**Files:**
- Modify: `tailwind.config.js`

- [ ] **Step 1: Add `danger` color**

In `tailwind.config.js`, add `danger: '#E5484D'` to the colors object:

```js
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{tsx,ts,html}'],
  theme: {
    extend: {
      colors: {
        accent: '#5E6AD2',
        accent2: '#4E5BC7',
        'accent-soft': '#EEF0FB',
        surface: '#FAFAFA',
        canvas: '#FFFFFF',
        panel: '#F7F7F8',
        line: '#ECECEE',
        text: '#18181B',
        text2: '#3F3F46',
        muted: '#71717A',
        faint: '#A1A1AA',
        danger: '#E5484D',
      },
      fontFamily: {
        sans: ['Satoshi', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
```

- [ ] **Step 2: Verify**

Run: `npx tsc --noEmit`
Expected: No TypeScript errors (tailwind config is JS, no TS impact)

---

### Task 5: Add danger variant to Button

**Files:**
- Modify: `src/popup/components/Button.tsx`

- [ ] **Step 1: Add `danger` variant**

Replace the file with:

```tsx
import React from 'react'

interface Props {
  children: React.ReactNode
  onClick?: () => void
  variant?: 'primary' | 'ghost' | 'danger'
  disabled?: boolean
  className?: string
}

export function Button({ children, onClick, variant = 'primary', disabled, className = '' }: Props) {
  const base = 'inline-flex items-center justify-center rounded-lg text-sm font-medium transition-colors focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed px-3 py-1.5'
  const variants = {
    primary: 'bg-accent text-white hover:bg-accent2',
    ghost: 'text-muted hover:bg-panel hover:text-text',
    danger: 'bg-danger text-white hover:opacity-90',
  }
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`${base} ${variants[variant]} ${className}`}
    >
      {children}
    </button>
  )
}
```

- [ ] **Step 2: Verify**

Run: `npx tsc --noEmit`
Expected: No errors

---

### Task 6: Create Header component

**Files:**
- Create: `src/popup/components/Header.tsx`

- [ ] **Step 1: Write `src/popup/components/Header.tsx`**

```tsx
import React from 'react'
import { Button } from './Button'

interface Props {
  onSave: () => void
  saving: boolean
}

export function Header({ onSave, saving }: Props) {
  return (
    <div className="flex items-center justify-between px-3 py-2 border-b border-line shrink-0">
      <span className="text-xs font-semibold text-muted">Linkverse</span>
      <Button onClick={onSave} disabled={saving} className="!px-2 !py-1 text-xs">
        {saving ? '…' : '+ Save'}
      </Button>
    </div>
  )
}
```

- [ ] **Step 2: Verify**

Run: `npx tsc --noEmit`
Expected: No errors

---

### Task 7: Create SearchBar component

**Files:**
- Create: `src/popup/components/SearchBar.tsx`

- [ ] **Step 1: Write `src/popup/components/SearchBar.tsx`**

```tsx
import React from 'react'

interface Props {
  value: string
  onChange: (query: string) => void
}

export function SearchBar({ value, onChange }: Props) {
  return (
    <div className="relative px-3 py-2">
      <svg
        className="absolute left-5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-faint pointer-events-none"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
      <input
        type="text"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder="Search links..."
        className="w-full pl-7 pr-7 py-1.5 text-xs rounded-lg border border-line bg-canvas text-text placeholder:text-faint focus:outline-none focus:border-accent"
      />
      {value && (
        <button
          onClick={() => onChange('')}
          className="absolute right-5 top-1/2 -translate-y-1/2 text-faint hover:text-muted text-sm leading-none"
        >
          ×
        </button>
      )}
    </div>
  )
}
```

- [ ] **Step 2: Verify**

Run: `npx tsc --noEmit`
Expected: No errors

---

### Task 8: Create CollectionChips component

**Files:**
- Create: `src/popup/components/CollectionChips.tsx`

- [ ] **Step 1: Write `src/popup/components/CollectionChips.tsx`**

```tsx
import React from 'react'
import type { Collection } from '../../types/interfaces'

interface Props {
  collections: Collection[]
  activeId: string | null
  onChange: (id: string | null) => void
}

export function CollectionChips({ collections, activeId, onChange }: Props) {
  return (
    <div className="flex gap-1.5 px-3 py-2 overflow-x-auto shrink-0 scrollbar-none">
      <button
        onClick={() => onChange(null)}
        className={`shrink-0 px-2.5 py-1 text-xs rounded-full transition-colors ${
          activeId === null
            ? 'bg-accent text-white'
            : 'bg-panel text-muted hover:bg-line'
        }`}
      >
        All
      </button>
      {collections.map(col => (
        <button
          key={col.id}
          onClick={() => onChange(activeId === col.id ? null : col.id)}
          className={`shrink-0 px-2.5 py-1 text-xs rounded-full transition-colors ${
            activeId === col.id
              ? 'bg-accent text-white'
              : 'bg-panel text-muted hover:bg-line'
          }`}
        >
          {col.name}
        </button>
      ))}
    </div>
  )
}
```

- [ ] **Step 2: Verify**

Run: `npx tsc --noEmit`
Expected: No errors

---

### Task 9: Create Toast component

**Files:**
- Create: `src/popup/components/Toast.tsx`

- [ ] **Step 1: Write `src/popup/components/Toast.tsx`**

```tsx
import React, { useEffect } from 'react'

interface Props {
  message: string
  type?: 'success' | 'error'
  onDismiss: () => void
}

export function Toast({ message, type = 'success', onDismiss }: Props) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, 3000)
    return () => clearTimeout(timer)
  }, [onDismiss])

  const bg = type === 'success' ? 'bg-green-600' : 'bg-danger'
  return (
    <div className={`fixed bottom-3 left-3 right-3 z-50 ${bg} text-white text-xs px-3 py-2 rounded-lg shadow-lg`}>
      {message}
    </div>
  )
}
```

- [ ] **Step 2: Verify**

Run: `npx tsc --noEmit`
Expected: No errors

---

### Task 10: Create EmptyState component

**Files:**
- Create: `src/popup/components/EmptyState.tsx`

- [ ] **Step 1: Write `src/popup/components/EmptyState.tsx`**

```tsx
import React from 'react'
import { Button } from './Button'

interface Props {
  onSave: () => void
}

export function EmptyState({ onSave }: Props) {
  return (
    <div className="flex flex-col items-center justify-center py-10 px-4 text-center">
      <div className="text-3xl mb-3">📚</div>
      <p className="text-sm font-medium text-text mb-1">No saved links yet</p>
      <p className="text-xs text-muted mb-4">Save the current page to get started</p>
      <Button onClick={onSave}>+ Save Current Page</Button>
    </div>
  )
}
```

- [ ] **Step 2: Verify**

Run: `npx tsc --noEmit`
Expected: No errors

---

### Task 11: Create LinkCard component

**Files:**
- Create: `src/popup/components/LinkCard.tsx`

- [ ] **Step 1: Write `src/popup/components/LinkCard.tsx`**

```tsx
import React, { useState } from 'react'
import type { Link, Collection } from '../../types/interfaces'
import { TagInput } from './TagInput'
import { CollectionPicker } from './CollectionPicker'
import { Button } from './Button'

interface Props {
  link: Link
  collections: Collection[]
  onUpdate: (id: string, tags: string[], collectionId: string | null) => void
  onDelete: (id: string) => void
}

export function LinkCard({ link, collections, onUpdate, onDelete }: Props) {
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [editTags, setEditTags] = useState<string[]>(link.tags ?? [])
  const [editCollectionId, setEditCollectionId] = useState<string | null>(link.collectionId ?? null)

  function handleSaveEdit() {
    onUpdate(link.id, editTags, editCollectionId)
    setEditing(false)
  }

  function handleCancelEdit() {
    setEditTags(link.tags ?? [])
    setEditCollectionId(link.collectionId ?? null)
    setEditing(false)
  }

  function handleCopy() {
    navigator.clipboard.writeText(link.url)
  }

  function handleOpen() {
    chrome.tabs.create({ url: link.url, active: false })
  }

  if (deleting) {
    return (
      <div className="p-3 bg-canvas border border-line rounded-lg">
        <p className="text-xs text-text mb-2">
          Remove "<span className="font-medium">{link.title}</span>"?
        </p>
        <div className="flex gap-2 justify-end">
          <Button variant="ghost" onClick={() => setDeleting(false)} className="!text-xs !px-2 !py-1">
            Cancel
          </Button>
          <Button variant="danger" onClick={() => onDelete(link.id)} className="!text-xs !px-2 !py-1">
            Delete
          </Button>
        </div>
      </div>
    )
  }

  if (editing) {
    return (
      <div className="p-3 bg-canvas border border-line rounded-lg flex flex-col gap-2">
        <TagInput value={editTags} onChange={setEditTags} />
        {collections.length > 0 && (
          <CollectionPicker collections={collections} value={editCollectionId} onChange={setEditCollectionId} />
        )}
        <div className="flex gap-2 justify-end">
          <Button variant="ghost" onClick={handleCancelEdit} className="!text-xs !px-2 !py-1">
            Cancel
          </Button>
          <Button onClick={handleSaveEdit} className="!text-xs !px-2 !py-1">
            Save
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="p-3 bg-canvas border border-line rounded-lg hover:border-muted transition-colors">
      <div className="flex gap-2.5">
        {(link.image || link.favicon) && (
          <img
            src={link.image || link.favicon}
            alt=""
            className="w-12 h-10 object-cover rounded shrink-0 mt-0.5"
            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
          />
        )}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-text leading-snug line-clamp-2">{link.title}</p>
          <p className="text-xs text-muted mt-0.5 truncate">{link.domain}</p>
        </div>
      </div>

      {(link.tags && link.tags.length > 0) && (
        <div className="flex flex-wrap gap-1 mt-2">
          {link.tags.map(tag => (
            <span
              key={tag}
              className="bg-accent-soft text-accent text-xs px-1.5 py-0.5 rounded cursor-pointer hover:opacity-80"
              onClick={() => {
                setEditTags(link.tags ?? [])
                setEditCollectionId(link.collectionId ?? null)
                setEditing(true)
              }}
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center gap-3 mt-2 pt-1.5 border-t border-line">
        <button
          onClick={handleCopy}
          title="Copy URL"
          className="text-faint hover:text-muted transition-colors text-xs leading-none"
        >
          📋
        </button>
        <button
          onClick={handleOpen}
          title="Open in new tab"
          className="text-faint hover:text-muted transition-colors text-xs leading-none"
        >
          🔗
        </button>
        <button
          onClick={() => {
            setEditTags(link.tags ?? [])
            setEditCollectionId(link.collectionId ?? null)
            setEditing(true)
          }}
          title="Edit tags"
          className="text-faint hover:text-muted transition-colors text-xs leading-none"
        >
          ✏️
        </button>
        <button
          onClick={() => setDeleting(true)}
          title="Delete"
          className="text-faint hover:text-danger transition-colors text-xs leading-none ml-auto"
        >
          🗑
        </button>
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Verify**

Run: `npx tsc --noEmit`
Expected: No errors

---

### Task 12: Create SaveModal component

**Files:**
- Create: `src/popup/components/SaveModal.tsx`

- [ ] **Step 1: Write `src/popup/components/SaveModal.tsx`**

```tsx
import React from 'react'
import type { AnalysisResult } from '../../background/analyze'
import type { Collection } from '../../types/interfaces'
import { PreviewCard } from './PreviewCard'
import { TagInput } from './TagInput'
import { CollectionPicker } from './CollectionPicker'
import { Button } from './Button'

type ModalPhase = 'analyzing' | 'preview' | 'saving' | 'saved' | 'duplicate' | 'error'

interface Props {
  phase: ModalPhase
  result: AnalysisResult | null
  tags: string[]
  collectionId: string | null
  collections: Collection[]
  error: string | null
  onTagsChange: (tags: string[]) => void
  onCollectionChange: (id: string | null) => void
  onSave: () => void
  onClose: () => void
}

export function SaveModal({
  phase,
  result,
  tags,
  collectionId,
  collections,
  error,
  onTagsChange,
  onCollectionChange,
  onSave,
  onClose,
}: Props) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-canvas rounded-xl shadow-xl w-[320px] max-h-[80vh] overflow-y-auto m-3">
        {phase === 'analyzing' && (
          <div className="p-4">
            <PreviewCard result={{} as AnalysisResult} loading />
          </div>
        )}

        {(phase === 'preview' || phase === 'saving') && result && (
          <>
            <PreviewCard result={result} />

            {result.status !== 'ok' && (
              <div className="mx-4 px-2 py-1 text-xs rounded bg-amber-50 text-amber-700 border border-amber-200">
                {result.status === 'dead' && '⚠ This link may be dead'}
                {result.isAuthGated && '🔒 Login required to view'}
              </div>
            )}

            <div className="px-4 pb-3 flex flex-col gap-2">
              <TagInput value={tags} onChange={onTagsChange} />
              {collections.length > 0 && (
                <CollectionPicker collections={collections} value={collectionId} onChange={onCollectionChange} />
              )}
            </div>

            <div className="flex items-center justify-end gap-2 px-4 pb-4">
              <Button variant="ghost" onClick={onClose}>Cancel</Button>
              <Button onClick={onSave} disabled={phase === 'saving'}>
                {phase === 'saving' ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </>
        )}

        {phase === 'saved' && (
          <div className="p-6 text-center">
            <div className="text-2xl mb-2">✓</div>
            <p className="text-sm font-medium text-text">Saved!</p>
            <p className="text-xs text-muted mt-1 mb-3">Link added to your library</p>
            <Button variant="ghost" onClick={onClose}>Close</Button>
          </div>
        )}

        {phase === 'duplicate' && (
          <div className="p-6 text-center">
            <div className="text-2xl mb-2">📌</div>
            <p className="text-sm font-medium text-text">Already saved</p>
            <p className="text-xs text-muted mt-1 mb-3">This link is already in your library</p>
            <Button variant="ghost" onClick={onClose}>Close</Button>
          </div>
        )}

        {phase === 'error' && (
          <div className="p-6 text-center">
            <p className="text-sm font-medium text-danger">Could not save</p>
            <p className="text-xs text-muted mt-1 mb-3">{error}</p>
            <Button variant="ghost" onClick={onClose}>Close</Button>
          </div>
        )}
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Verify**

Run: `npx tsc --noEmit`
Expected: No errors

---

### Task 13: Rewrite App.tsx with library-first architecture

**Files:**
- Modify: `src/popup/App.tsx`

- [ ] **Step 1: Replace `src/popup/App.tsx` completely**

```tsx
import React, { useEffect, useReducer, useCallback } from 'react'
import type { AnalysisResult } from '../background/analyze'
import type { Link, Collection } from '../types/interfaces'
import type { SWMessage, SWResponse } from '../shared/messages'
import { Header } from './components/Header'
import { SearchBar } from './components/SearchBar'
import { CollectionChips } from './components/CollectionChips'
import { LinkCard } from './components/LinkCard'
import { Toast } from './components/Toast'
import { EmptyState } from './components/EmptyState'
import { SaveModal } from './components/SaveModal'

type AppPhase = 'loading' | 'ready' | 'error'
type ModalPhase = 'hidden' | 'analyzing' | 'preview' | 'saving' | 'saved' | 'duplicate' | 'error'

interface State {
  phase: AppPhase
  links: Link[]
  collections: Collection[]
  activeCollection: string | null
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
}

type Action =
  | { type: 'SET_LOADING' }
  | { type: 'SET_READY'; links: Link[]; collections: Collection[] }
  | { type: 'SET_ERROR'; message: string }
  | { type: 'SET_ACTIVE_COLLECTION'; id: string | null }
  | { type: 'SET_SEARCH_QUERY'; query: string }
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
  | { type: 'SHOW_TOAST'; message: string; toastType: 'success' | 'error' }
  | { type: 'DISMISS_TOAST' }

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
    case 'SET_SEARCH_QUERY':
      return { ...state, searchQuery: action.query }
    case 'OPEN_MODAL':
      return { ...state, modalPhase: 'hidden', modalResult: null, modalTags: [], modalCollectionId: null, modalError: null, saving: true }
    case 'SET_MODAL_ANALYZING':
      return { ...state, modalPhase: 'analyzing' }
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
    case 'SHOW_TOAST':
      return { ...state, toastMessage: action.message, toastType: action.toastType }
    case 'DISMISS_TOAST':
      return { ...state, toastMessage: null }
    default:
      return state
  }
}

const initialState: State = {
  phase: 'loading',
  links: [],
  collections: [],
  activeCollection: null,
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

  // Load links and collections on mount
  useEffect(() => {
    async function init() {
      try {
        const [linksResp, colsResp] = await Promise.all([
          sendMessage({ type: 'LIST_LINKS' }),
          sendMessage({ type: 'LIST_COLLECTIONS' }),
        ])

        const links = linksResp.type === 'LINKS_RESULT' ? linksResp.links : []
        const collections = colsResp.type === 'COLLECTIONS_RESULT' ? colsResp.collections : []
        dispatch({ type: 'SET_READY', links, collections })
      } catch (err) {
        dispatch({ type: 'SET_ERROR', message: String(err) })
      }
    }
    init()
  }, [])

  // ── Save flow ──
  const handleOpenSave = useCallback(async () => {
    dispatch({ type: 'OPEN_MODAL' })
    dispatch({ type: 'SET_MODAL_ANALYZING' })

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (!tab?.id || !tab.url) {
        dispatch({ type: 'SET_MODAL_ERROR', message: 'Cannot access current page.' })
        return
      }

      const resp = await sendMessage({
        type: 'ANALYZE_TAB',
        tabId: tab.id,
        tabUrl: tab.url,
        tabTitle: tab.title ?? '',
      })

      if (resp.type === 'ANALYSIS_RESULT') {
        dispatch({ type: 'SET_MODAL_PREVIEW', result: resp.result })
      } else if (resp.type === 'ERROR') {
        dispatch({ type: 'SET_MODAL_ERROR', message: resp.message })
      }
    } catch (err) {
      dispatch({ type: 'SET_MODAL_ERROR', message: String(err) })
    }
  }, [])

  const handleSave = useCallback(async () => {
    if (state.modalPhase !== 'preview' || !state.modalResult) return
    dispatch({ type: 'SET_MODAL_SAVING' })

    try {
      const resp = await sendMessage({
        type: 'SAVE_LINK',
        result: state.modalResult,
        tags: state.modalTags,
        collectionId: state.modalCollectionId,
      })

      if (resp.type === 'SAVE_RESULT') {
        if (resp.duplicate) {
          dispatch({ type: 'SET_MODAL_DUPLICATE' })
        } else {
          dispatch({ type: 'SET_MODAL_SAVED' })
          if (resp.link) {
            dispatch({ type: 'PREPEND_LINK', link: resp.link })
          }
        }
      } else if (resp.type === 'ERROR') {
        dispatch({ type: 'SET_MODAL_ERROR', message: resp.message })
      }
    } catch (err) {
      dispatch({ type: 'SET_MODAL_ERROR', message: String(err) })
    }
  }, [state.modalPhase, state.modalResult, state.modalTags, state.modalCollectionId])

  // ── Edit flow ──
  const handleUpdate = useCallback(async (id: string, tags: string[], collectionId: string | null) => {
    dispatch({ type: 'UPDATE_LINK', id, tags, collectionId })
    try {
      const resp = await sendMessage({ type: 'UPDATE_LINK', id, tags, collectionId })
      if (resp.type === 'UPDATE_RESULT') {
        dispatch({ type: 'UPDATE_LINK', id, tags: resp.link.tags ?? [], collectionId: resp.link.collectionId ?? null })
      } else if (resp.type === 'ERROR') {
        dispatch({ type: 'SHOW_TOAST', message: 'Failed to update link', toastType: 'error' })
      }
    } catch {
      dispatch({ type: 'SHOW_TOAST', message: 'Failed to update link', toastType: 'error' })
    }
  }, [])

  // ── Delete flow ──
  const handleDelete = useCallback(async (id: string) => {
    dispatch({ type: 'REMOVE_LINK', id })
    try {
      const resp = await sendMessage({ type: 'DELETE_LINK', id })
      if (resp.type === 'DELETE_RESULT' && resp.success) {
        dispatch({ type: 'SHOW_TOAST', message: 'Link removed', toastType: 'success' })
      } else {
        dispatch({ type: 'SHOW_TOAST', message: 'Failed to delete link', toastType: 'error' })
      }
    } catch {
      dispatch({ type: 'SHOW_TOAST', message: 'Failed to delete link', toastType: 'error' })
    }
  }, [])

  // ── Filter links ──
  const filteredLinks = state.links.filter(link => {
    if (state.activeCollection && link.collectionId !== state.activeCollection) return false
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

  // ── Render ──
  if (state.phase === 'error') {
    return (
      <div className="p-4 text-center">
        <p className="text-sm font-medium text-danger">Something went wrong</p>
        <p className="text-xs text-muted mt-1">{state.appError}</p>
      </div>
    )
  }

  const showEmpty = state.phase === 'ready' && state.links.length === 0
  const showNoResults = state.phase === 'ready' && state.links.length > 0 && filteredLinks.length === 0

  return (
    <div className="flex flex-col max-h-[600px]">
      <Header onSave={handleOpenSave} saving={state.saving} />

      {!showEmpty && (
        <>
          <SearchBar value={state.searchQuery} onChange={(q) => dispatch({ type: 'SET_SEARCH_QUERY', query: q })} />
          {state.collections.length > 0 && (
            <CollectionChips
              collections={state.collections}
              activeId={state.activeCollection}
              onChange={(id) => dispatch({ type: 'SET_ACTIVE_COLLECTION', id })}
            />
          )}
        </>
      )}

      <div className="flex-1 overflow-y-auto px-3 pb-3">
        {state.phase === 'loading' && (
          <div className="flex flex-col gap-2 py-3">
            {[1, 2, 3].map(i => (
              <div key={i} className="p-3 bg-canvas border border-line rounded-lg animate-pulse">
                <div className="h-4 bg-panel rounded w-3/4 mb-2" />
                <div className="h-3 bg-panel rounded w-1/3" />
              </div>
            ))}
          </div>
        )}

        {showEmpty && <EmptyState onSave={handleOpenSave} />}

        {showNoResults && (
          <div className="py-10 text-center">
            <p className="text-xs text-muted">No links match your search</p>
            <button
              onClick={() => {
                dispatch({ type: 'SET_SEARCH_QUERY', query: '' })
                dispatch({ type: 'SET_ACTIVE_COLLECTION', id: null })
              }}
              className="text-xs text-accent mt-1 hover:underline"
            >
              Clear filters
            </button>
          </div>
        )}

        {!showEmpty && filteredLinks.length > 0 && (
          <div className="flex flex-col gap-2 pt-1">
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
          onClose={() => dispatch({ type: 'CLOSE_MODAL' })}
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
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: No errors

---

### Task 14: Build and verify

**Files:**
- None (build output only)

- [ ] **Step 1: Build the extension**

Run: `npm run build`
Expected: Build succeeds, output in `dist/`

- [ ] **Step 2: Verify dist structure**

Run: `ls dist/`
Expected: Contains `manifest.json`, `assets/`, `icons/`, `service-worker-loader.js`

- [ ] **Step 3: Verify manifest.json popup is configured**

Run: `cat dist/manifest.json | head -20`
Expected: `default_popup` points to `src/popup/index.html`

---

### Task 15: Run existing test suite

**Files:**
- None

- [ ] **Step 1: Run all tests to verify no regressions**

Run: `npx tsx test/runner.ts`
Expected: All existing tests pass (tests exercise DB, link preview, analyze, DOM extractor, DNR policy — no popup tests exist)

---

### Task 16: Commit

- [ ] **Step 1: Stage and commit**

```bash
git add src/shared/messages.ts src/background/db.ts src/background/index.ts tailwind.config.js
git add src/popup/App.tsx src/popup/components/Button.tsx
git add src/popup/components/Header.tsx src/popup/components/SearchBar.tsx src/popup/components/CollectionChips.tsx
git add src/popup/components/LinkCard.tsx src/popup/components/Toast.tsx src/popup/components/EmptyState.tsx
git add src/popup/components/SaveModal.tsx
git add docs/superpowers/specs/2026-06-10-popup-library-redesign.md docs/superpowers/plans/2026-06-10-popup-library-redesign.md
git commit -m "feat: redesign popup with library view and save modal

- Add modal-based save flow with inline preview
- Add full link library with search and collection filtering
- Add inline edit (tags, collection) and delete with confirmation
- Add new message types: LIST_LINKS, DELETE_LINK, UPDATE_LINK
- Add corresponding DB functions: listLinks, deleteLink, updateLink
- Add danger color variant to Button and Tailwind config
- New components: Header, SearchBar, CollectionChips, LinkCard, Toast, EmptyState, SaveModal"
```
