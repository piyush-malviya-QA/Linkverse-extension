# Popup Library Redesign

**Date:** 2026-06-10
**Status:** Approved

## Overview

Redesign the extension popup from a single-purpose "save" tool into a full-featured link library. The popup defaults to showing saved links, with saving triggered via a button that opens a modal preview.

## Architecture: Modal Save

User chose Approach B — the library list is the default view, saving happens in a modal overlay. This gives each mode full real estate and clean separation of concerns.

### Component Tree

```
App.tsx (useReducer state management)
├── Header
│   ├── Logo/title ("Linkverse")
│   └── SaveButton (triggers analyzeTab → opens SaveModal)
│
├── SearchBar (text input, clears on X, filters client-side)
│
├── CollectionChips (horizontal scroll, "All" + each collection, active state)
│
├── LinkList (scrollable container)
│   └── LinkCard[] (repeated, keyed by id)
│       ├── Thumbnail/favicon (48px, left)
│       ├── Title (2-line clamp) + Domain (muted)
│       ├── TagChips (display; click to toggle InlineTagEditor)
│       ├── ActionRow (Copy URL · Open · Delete icons)
│       └── InlineDeleteConfirm (replaces card content on delete click)
│
├── SaveModal (conditional, renders over backdrop)
│   ├── Backdrop (bg-black/30, backdrop-blur-sm)
│   ├── PreviewCard (reuse existing component)
│   ├── TagInput (reuse existing component)
│   ├── CollectionPicker (reuse existing component)
│   └── ButtonRow (Cancel ghost · Save primary)
│
├── EmptyState (when no links saved and not loading)
│   └── Icon + message + CTA to save first link
│
└── Toast (brief notifications: saved, deleted, error)
```

## Data Flow

### Messages (extend `src/shared/messages.ts`)

| Message | Direction | Purpose |
|---------|-----------|---------|
| `LIST_LINKS` | Popup → SW | Request all saved links |
| `LIST_LINKS_RESULT` | SW → Popup | Returns `Link[]` sorted by `createdAt` desc |
| `DELETE_LINK` | Popup → SW | Delete by `id` |
| `DELETE_LINK_RESULT` | SW → Popup | `{ success: true }` or error |
| `UPDATE_LINK` | Popup → SW | Partial update (tags, collectionId) |
| `UPDATE_LINK_RESULT` | SW → Popup | Updated `Link` object |

Existing messages (`ANALYZE_TAB`, `SAVE_LINK`, `LIST_COLLECTIONS`) remain unchanged.

### State (useReducer in App.tsx)

```ts
type Phase = 'idle' | 'loading' | 'error';

interface State {
  links: Link[];
  collections: Collection[];
  activeCollection: string | null;  // null = "All"
  searchQuery: string;
  phase: Phase;
  error: string | null;
  modalPhase: 'hidden' | 'analyzing' | 'preview' | 'saving' | 'saved' | 'duplicate' | 'error';
  modalResult: AnalysisResult | null;
  modalTags: string[];
  modalCollectionId: string;
  modalError: string | null;
}
```

### Startup

1. Send `LIST_COLLECTIONS` and `LIST_LINKS` in parallel
2. Render filtered list from state
3. If IndexedDB not ready, show skeleton list → timeout → error state

### Save flow

1. Click [+] save button → send `ANALYZE_TAB`
2. Modal opens with skeleton, transitions to preview when analysis returns
3. Analysis failure: show error in modal, allow save with just URL+domain
4. User edits tags/collection → clicks Save → send `SAVE_LINK`
5. Success: close modal, prepend new link to list state
6. Duplicate: show "Already saved" in modal with note

### Edit flow

1. Click tag area on LinkCard → expand inline tag editor
2. Add/remove tags, change collection
3. Blur or confirm → send `UPDATE_LINK`
4. On success, update card in local list

### Delete flow

1. Click delete icon → card content replaced with confirmation
2. "Remove [title]?" with Cancel / Delete (red) buttons
3. Confirm → send `DELETE_LINK` → remove card from list
4. Fail → show toast, restore card

### Search & filter

- All filtering is client-side (list fits in popup memory)
- `searchQuery`: match title, domain, URL, tags (case-insensitive)
- `activeCollection`: filter by `collectionId`; `null` = show all
- Empty filter result: show "No matches" with suggestion to clear filters

## Service Worker & DB Changes

### `src/background/db.ts`

- `listLinks()` — iterate Y.Map values, return sorted by `createdAt` desc
- `deleteLink(id: string)` — `links.delete(id)`
- `updateLink(id: string, fields: Partial<Pick<Link, 'tags' | 'collectionId'>>)` — get existing, merge, `links.set(id, updated)`

### `src/background/index.ts`

- Add handlers for `LIST_LINKS`, `DELETE_LINK`, `UPDATE_LINK`
- No changes to existing `ANALYZE_TAB` or `SAVE_LINK` handlers

## Styling

- Reuse existing Tailwind theme (accent, surface, canvas, line, text, muted, faint)
- Add `danger: #E5484D` to `tailwind.config.js` for delete actions
- LinkCard: `bg-canvas border border-line rounded-lg`, hover shadow-soft
- CollectionChips: active = `bg-accent text-white`, inactive = `bg-panel text-muted hover:bg-line`
- Modal: `bg-canvas rounded-xl shadow-xl` centered, backdrop `bg-black/30 backdrop-blur-sm`
- EmptyState: centered, muted text, icon from emoji or inline SVG
- Toast: fixed bottom, auto-dismiss 3s, subtle slide-up animation
- Font: Satoshi (already configured)
- All text sizes: `text-xs` / `text-sm` for compact popup density

## Error Handling

| Scenario | Behavior |
|----------|----------|
| No links saved yet | EmptyState with CTA |
| IndexedDB load timeout | Skeleton list → error with retry |
| Analysis fails (chrome://, PDF) | Modal shows error, allows save with URL + domain only |
| Duplicate URL on save | Modal shows "Already saved" message |
| Delete/update API fails | Toast error, revert UI state |
| Empty search/filter result | "No links match your search" with clear button |
| Modal dismiss (Escape / click backdrop) | Close without saving (no state change needed) |

## New Components

| Component | Lines (est.) | Purpose |
|-----------|-------------|---------|
| `Header` | 30 | Logo + save button bar |
| `SearchBar` | 25 | Filter input with clear icon |
| `CollectionChips` | 40 | Horizontal scrollable filter chips |
| `LinkCard` | 80 | Card with thumbnail, title, domain, tags, actions |
| `LinkList` | 30 | Scrollable container with empty state |
| `SaveModal` | 60 | Modal overlay with preview + form |
| `EmptyState` | 15 | First-time user messaging |
| `Toast` | 25 | Transient notification |
| `ConfirmDelete` | 20 | Inline delete confirmation |

## Existing Components to Modify

| Component | Change |
|-----------|--------|
| `App.tsx` | Full rewrite: useReducer, library-first architecture |
| `Button.tsx` | Add `danger` variant |

## What Does NOT Change

- Background service worker analysis pipeline (Path A + B)
- DOM extractor, link preview parser, oEmbed, unfurl policy, URL cleaner
- Yjs + IndexedDB persistence layer (`ydoc.ts`)
- Vite + CRXJS build config
- Tailwind config (except adding `danger` color)
- Manifest permissions
- Existing message types (SAVE_LINK, ANALYZE_TAB, LIST_COLLECTIONS)
