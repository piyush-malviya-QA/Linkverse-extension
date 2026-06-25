# Linkverse Extension — Feature Documentation

> Chrome (Manifest V3) link-saving / bookmarking extension. This document describes
> the features as implemented in `src/`, grounded in the source files cited inline.

> **⚠️ Document status — read first.** This doc was authored as a snapshot of the
> codebase, then the codebase changed. Two things are now different from what some
> sections below describe:
> 1. **Device-to-device sync was removed.** The `src/background/sync/` provider, the
>    offscreen document (`src/offscreen/`), the QR pairing UI (`PairingPanel`), the
>    pairing/sync messages, and the `qrcode` dependency are all gone. The Yjs +
>    y-indexeddb local store was **kept** — but it now lives directly in the service
>    worker (`src/background/index.ts` calls `db.ts`); there is no longer an offscreen
>    document. Wherever §2–§6 say "offscreen document" or "sync provider," read that as
>    historical. **§6 (Sync / device pairing) describes a feature that no longer exists.**
> 2. **Supabase email/password auth was added** — a sign in / sign up gate in the popup
>    (`src/popup/components/AuthScreen.tsx`, `src/shared/supabase.ts`,
>    `src/shared/chromeStorageAdapter.ts`, `src/utils/passwordStrength.ts`), using the
>    same Supabase project as the mobile app. See §9 below.

## 1. Overview

Linkverse is a one-click "save this page" bookmarking extension. From the toolbar
popup (or a keyboard shortcut, or a right-click on any link) it analyzes a URL —
cleaning tracking parameters, resolving shorteners, detecting the platform, and
unfurling rich metadata (title, description, image, author, favicon) via oEmbed,
live DOM extraction, or a server-side HTML fetch — and stores the result locally.
Saved links live in a Yjs CRDT document persisted to IndexedDB, and can be
organized with **collections** and **tags**, searched, filtered, and edited from a
React 19 popup or a full-page library view. A device-pairing / QR-code sync feature
(end-to-end encrypted, over WebSocket) exists but is **slated for removal** (see §6).

## 2. Architecture

Three execution contexts cooperate, plus a local CRDT data store:

```
                 ┌──────────────────────────────────────────────┐
                 │  POPUP  (React 19, src/popup)                 │
                 │  - App.tsx state machine (useReducer)         │
                 │  - SaveModal, LinkCard, FilterBar, Header,    │
                 │    PairingPanel, ProxiedImage, …              │
                 └───────────────┬──────────────────────────────┘
                  chrome.runtime.sendMessage (SWMessage / SWResponse)
                                 │
                 ┌───────────────▼──────────────────────────────┐
                 │  SERVICE WORKER  (src/background/index.ts)    │
                 │  Thin router. Handles only worker-only APIs:  │
                 │  - ANALYZE_TAB (scripting.executeScript)      │
                 │  - FETCH_IMAGE (image proxy)                  │
                 │  - GET_PAIRING_INFO                           │
                 │  - context menu, unfurl DNR rules             │
                 │  Everything touching the Y.Doc is forwarded → │
                 └───────────────┬──────────────────────────────┘
                  chrome.runtime.sendMessage({__offscreen:true, payload})
                                 │
                 ┌───────────────▼──────────────────────────────┐
                 │  OFFSCREEN DOCUMENT  (src/offscreen)          │
                 │  Always-on data + sync engine. Owns:          │
                 │  - Y.Doc + y-indexeddb persistence            │
                 │  - db.ts CRUD (save/list/update/delete)       │
                 │  - WebSocket sync provider                    │
                 │  Broadcasts LINKS_UPDATED on remote changes   │
                 └───────────────┬──────────────────────────────┘
                                 │
                 ┌───────────────▼──────────────────────────────┐
                 │  Y.Doc  (src/background/ydoc.ts)              │
                 │  Y.Map<Link> 'links' + Y.Map<Collection>      │
                 │  'collections' → IndexeddbPersistence         │
                 │  ('linkverse' DB)                             │
                 └──────────────────────────────────────────────┘
```

**Why the offscreen document?** A MV3 service worker is killed after ~30s idle. The
Y.Doc, IndexedDB store, and persistent sync WebSocket are therefore hosted in an
offscreen document, which lives for the whole browser session. The service worker is
a thin router that forwards data/sync requests to it
(`src/background/index.ts`, `src/offscreen/offscreen.ts`). The offscreen document is
not declared in the manifest; it is registered as an extra Vite/`@crxjs` HTML entry
point (`vite.config.ts`) and created at runtime via `chrome.offscreen.createDocument`
(reason `BLOBS`).

**Data flow (save):** popup → `ANALYZE_TAB` → SW injects `extractMetaFromDom` into the
page (or falls back to a remote fetch) → `AnalysisResult` returned to popup → user
confirms in `SaveModal` → `SAVE_LINK` → SW forwards to offscreen → `db.saveLink`
writes to the Y.Map → optimistic prepend in the popup.

**Data flow (live sync):** offscreen `ydoc.on('update')` with origin `remote-ws`
broadcasts `LINKS_UPDATED`; the popup listens and re-fetches links/collections
(`App.tsx`).

The message protocol is fully typed in `src/shared/messages.ts` (`SWMessage` union for
popup→SW, `SWResponse` union for SW→popup). Offscreen-bound messages are wrapped as
`{ __offscreen: true, payload }`.

## 3. Feature list

### Saving links

- **Save current tab** — toolbar "Save" button / `EmptyState` button →
  `App.handleOpenSave` queries the active tab and sends `ANALYZE_TAB`
  (`src/popup/App.tsx`, `src/popup/components/Header.tsx`,
  `src/popup/components/EmptyState.tsx`).
- **Keyboard shortcut** — `Ctrl+Shift+S` / `Cmd+Shift+S` opens the popup
  (`commands._execute_action` in `manifest.config.ts`).
- **Right-click context-menu save** — "Save to Linkverse" appears on link targets
  (`contexts: ['link']`). On click the SW analyzes the link URL with
  `analyzeRemoteUrl`, stores a `pendingSave` in `chrome.storage.local`, and opens the
  popup (`chrome.action.openPopup`, Chrome 127+) or falls back to an action badge
  ("1"). The popup picks up `pendingSave` on mount and pre-fills the save modal
  (`src/background/index.ts` context-menu listener; `App.tsx` pending-save effect).
- **Save modal flow** — `SaveModal` walks phases
  `analyzing → preview → saving → saved/duplicate/error`. Shows a preview card, lets
  the user add tags and pick a collection, and warns when `status !== 'ok'`
  ("This link may be dead" / "Login required to view")
  (`src/popup/components/SaveModal.tsx`, `App.tsx` `ModalPhase`).
- **Duplicate detection on save** — `db.saveLink` returns the existing record if the
  `url` or `originalUrl` already exists; the offscreen handler reports
  `duplicate: true` and the popup shows a "Link already saved" toast
  (`src/background/db.ts`, `src/offscreen/offscreen.ts`, `App.handleSave`).

### Link analysis / unfurling

Two analysis paths in `src/background/analyze.ts`:

- **Path A — active tab (`analyzeActiveTab`)**: the SW injects `extractMetaFromDom`
  (`src/background/domExtractor.ts`) into the live page to read Open Graph / Twitter
  card / `<meta>` tags, JSON-LD, canonical URL, and favicon `<link>` candidates. The
  URL is cleaned (`cleanUrl`), the domain and platform are detected, the best favicon
  is chosen (`pickFavicon`), and known oEmbed providers are enriched field-by-field.
  Status is assumed `ok` because the page is already loaded.
- **Path B — remote URL (`analyzeRemoteUrl`)**: used for the context menu, PDFs,
  `chrome://`, or when `executeScript` fails. Non-http(s) URLs short-circuit to a
  minimal result. The URL is cleaned; if it is a shortener it is resolved to canonical
  via a guarded dynamic import of `resolveUrl`; then `fetchLinkMetadata` and `fetchOEmbed`
  run in parallel (`Promise.allSettled`). HTTP status is classified into
  `ok / dead / unknown` with `errorDetail` (`auth_gated`, `bot_blocked`,
  `rate_limited`, `bad_request`, `connection_failed`) via `classifyStatus`.

Supporting modules:

- **HTML metadata fetch (`src/background/linkPreview.ts`)** — streams the response body
  only up to `</head>` or 512 KB, with a 10s timeout. Parses with a fast regex path
  (OG/Twitter/standard meta, `<title>`, JSON-LD, ranked favicon candidates) and an
  `htmlparser2` fallback when the regex misses title or favicons. Decodes HTML
  entities. Results are TTL-cached (1h, 500 entries) with in-flight de-duplication.
  Applies a per-domain unfurl User-Agent (see DNR rules below) and retries once on
  connection failure.
- **oEmbed (`src/background/oEmbed.ts`)** — calls the provider oEmbed endpoint from the
  platform registry, extracts title/thumbnail/author/description, treats an empty shell
  (e.g. Instagram without a Graph token) as "no oEmbed", and TTL-caches (1h, 300).
- **Platform detection (`src/utils/platformRegistry.ts`, `getPlatform.ts`)** — ~40
  platforms across Video, Music, Social, Dev, Publishing, Photos, Reference, Shopping,
  Productivity; many carry an `oEmbedEndpoint` builder (YouTube, Vimeo, TikTok, Twitch,
  Spotify, SoundCloud, Reddit, CodePen, Loom, Flickr, etc.).
- **URL cleaning (`src/utils/urlCleaner.ts`)** — strips a large allowlist of tracking
  params (UTM, gclid/gbraid, fbclid, twclid, TikTok/Pinterest/LinkedIn/Flipkart, `si`,
  `ref`, …) and normalizes via `normalize-url`.
- **Shortener resolution (`src/utils/urlResolver.ts`)** — HEAD-then-GET with redirect
  following, timeouts, HTML-body sanity check, and a 5-min cache. Recognizes shortener
  domains (bit.ly, t.co, youtu.be, amzn.to, fkrt.co, redd.it, pin.it, …). Note: a pure
  `isShortenerUrl` is duplicated inline in `analyze.ts` to avoid a React-Native import
  at module load.
- **Domain extraction (`src/utils/urlUtils.ts`)** — registrable domain via `tldts`.

### Collections

- Create from the header ("Collection" button → inline name input → `CREATE_COLLECTION`)
  (`src/popup/components/Header.tsx`).
- Assign on save and on edit via `CollectionPicker`
  (`src/popup/components/CollectionPicker.tsx`).
- Filter the list by collection (`FilterBar` dropdown). `CollectionChips` is an
  alternative pill-style selector component (present but not wired into `App.tsx`).
- Three default collections (Reading, Work, Personal) are seeded on first run if none
  exist (`db.ensureDefaultCollections`, called from the offscreen document on load).
  Collections sort by `sortOrder` then name.

### Tags

- Free-form tag entry with `TagInput`: Enter or comma commits a tag, Backspace on empty
  input removes the last, tags are lowercased and spaces become hyphens, duplicates are
  rejected (`src/popup/components/TagInput.tsx`).
- Tags shown as chips on each `LinkCard`; clicking a chip opens inline edit.
- Filter the list by tag (`FilterBar` dropdown, built from all tags in the library).

### Search & filtering

- **Search** — substring match (case-insensitive) over title, description, domain, URL,
  and tags (`App.filteredLinks`; UI in `FilterBar` and the standalone `SearchBar`).
- **Filters** — three dropdowns (domain, tag, collection) plus search combine; a "Clear"
  button resets all. A "No links match your search" state offers clear-filters
  (`src/popup/components/FilterBar.tsx`, `App.tsx`).

### Link list / cards

- `LinkCard` renders favicon/thumbnail, platform-or-domain label, title, tag chips, and
  a toolbar: **Copy URL** (clipboard), **Open** (new background tab), **Edit** (inline
  tags + collection), **Delete** (inline confirm). Has dedicated editing and
  delete-confirmation sub-views (`src/popup/components/LinkCard.tsx`).
- Optimistic UI: prepend on save, optimistic update/delete with rollback and error
  toasts in `App.tsx` (`handleUpdate`, `handleDelete`, `RESTORE_LINK`).
- Links sort newest-first by `createdAt` (`db.listLinks`).

### Image proxying

- `ProxiedImage` first tries to load the image directly; on error it asks the SW to
  fetch it (`FETCH_IMAGE`, `mode: 'no-cors'`) and returns a data URL, working around
  hotlink/CORS restrictions. Falls back to a placeholder tile on failure
  (`src/popup/components/ProxiedImage.tsx`, `FETCH_IMAGE` handler in
  `src/background/index.ts`).

### Read/unread state

- New links are saved with `state: 'unread'` (`src/offscreen/offscreen.ts`). The `Link`
  type also models `archived`. (The interface additionally defines pin/resurface/reminder
  fields — `pinned`, `resurfaceEnabled`, `nextResurfaceAt`, `reminderChoice`, `readAt`,
  etc. — that are part of the shared data model but not surfaced in the extension UI.)

### Theme — "Midnight Atelier" dark theme

- Default dark palette (deep violet/indigo accents on near-black surfaces) defined as
  CSS variables in `src/styles/globals.css` (`:root` / `html[data-theme="dark"]`), with
  a matching light palette under `html[data-theme="light"]`. Tailwind maps these to
  semantic colors (`accent`, `canvas`, `panel`, `line`, `text`, `muted`, `danger`, …)
  in `tailwind.config.js`. The same tokens are mirrored in `src/styles/tokens.ts`.
- A sun/moon **theme toggle** in the header persists the choice to
  `localStorage['lv-ext-theme']` and sets `data-theme` on `<html>` (`Header.tsx`,
  `App.tsx`).

### Full-page library view

- Header "external" button opens `src/popup/full-page.html` (also the manifest
  `options_page`) — the same React app at a wider 900px layout (`Header.openFullPage`,
  `manifest.config.ts`).

### Notifications / toasts

- `Toast` auto-dismisses after 3s, success/error variants, used for save/update/delete
  feedback (`src/popup/components/Toast.tsx`).

## 4. Data model

Defined in `src/types/interfaces.d.ts`.

**`Link`** (key fields): `id` (UUID), `url`, `originalUrl?` (set only for resolved
shorteners), `status` (`ok | dead | unknown`), `errorDetail?`, `title`, `description`,
`domain`, `platform?`, `image?`, `favicon?`, `createdAt`, `tags?`, `author?`,
`collectionId?`, `state?` (`unread | archived`), plus the unsurfaced
resurface/reminder/pin fields (`pinned`, `resurfaceEnabled`, `resurfaceIntervalIdx`,
`nextResurfaceAt`, `reminderChoice`, `readAt`, `skipResurface`, `notificationId`).

**`Collection`**: `id`, `name`, `color?`, `sortOrder?`, `createdAt`.

**`SearchFilters`**: `query?`, `tag?`, `collectionId?`, `domain?`.

**Storage** — Yjs CRDT (`src/background/ydoc.ts`): a single `Y.Doc` with two top-level
maps, `links` (`Y.Map<Link>`) and `collections` (`Y.Map<Collection>`), persisted to
IndexedDB via `y-indexeddb` under the database name `linkverse`. `waitForReady()` races
the library's `whenSynced` against a 5s timeout so the extension degrades to in-memory
operation if IndexedDB is unavailable (private browsing, quota). All CRUD lives in
`src/background/db.ts`.

**Duplicate detection rules** — on save, `db.saveLink` calls `findByUrl` against both
`url` and (if present) `originalUrl`; an exact match on either returns the existing
record unchanged, and the save is reported as a duplicate. Matching is exact-string (no
fuzzy normalization beyond the earlier `cleanUrl` step). The stored `url` is the
resolved/cleaned URL; `originalUrl` is retained only for shortened links.

## 5. Background processing

- **Analysis pipeline** — described in §3 ("Link analysis / unfurling"): Path A live-DOM
  extraction vs. Path B remote fetch, oEmbed enrichment, status classification, caching,
  and in-flight de-duplication (`analyze.ts`, `domExtractor.ts`, `linkPreview.ts`,
  `oEmbed.ts`).
- **Unfurl DNR rules (`src/background/unfurlPolicy.ts`)** — `UNFURL_BOT_POLICIES` maps
  social-platform domains to crawler User-Agents (e.g. `facebookexternalhit` for the
  Meta family, `Twitterbot`, `LinkedInBot`, `Slackbot`, `Googlebot` for Flipkart). These
  are translated into MV3 `declarativeNetRequest` dynamic rules that rewrite the
  `User-Agent` header on the SW's `XMLHTTPREQUEST` fetches to those domains, so servers
  return unfurl-friendly OG metadata. Rules are (re)installed at SW startup and on
  install, clearing stale rules first (`installUnfurlRules`). `linkPreview.fetchHeadOnly`
  also sets the UA directly via `pickUnfurlBotUA`.
- **Offscreen document role** — owns the Y.Doc, IndexedDB persistence, the sync provider,
  and all data CRUD; seeds default collections; and broadcasts `LINKS_UPDATED` on remote
  updates. It exists because a service worker cannot hold a long-lived WebSocket or an
  always-warm in-memory CRDT (it is evicted when idle). See §2.

## 6. Sync / device pairing — REMOVED (historical)

> **🗑️ This entire feature has been removed from the codebase.** The text below is
> retained only as a record of what once existed (the QR pairing, WebSocket sync
> provider, crypto, pairing protocol, and offscreen document). None of these files
> exist anymore; the Yjs + y-indexeddb local store was kept and now runs directly in
> the service worker. Do not treat anything in this section as current behavior.

**Purpose** — share one link library across devices (e.g. the extension and a mobile
app) by joining a shared, end-to-end-encrypted sync "room".

- **Pairing secret & room derivation (`src/background/sync/crypto.ts`)** — a 32-byte
  random "library secret" (base64) is the root credential. HKDF-SHA-256 derives two
  things from it: an AES-GCM-256 `encKey` (info `linkverse-enc-key-v1`) and a 64-hex
  `roomId` (info `linkverse-room-id-v1`). The same secret deterministically yields the
  same room on every device.
- **Pairing info / QR (`src/background/sync/pairingInfo.ts`)** —
  `getOrCreatePairingInfo` returns the stored secret or mints+persists a fresh one only
  if none exists (a paired extension never re-mints, so existing devices aren't
  stranded). `buildQrPayload` emits the exact JSON the mobile app parses:
  `{ docId: roomId, secret, wsUrl }`. Default server `wss://sync.geassforge.com`.
- **QR pairing UI (`src/popup/components/PairingPanel.tsx`)** — a sync-status button in
  `App.tsx` (⚡ synced / ⊕ not configured / ↻ other) opens `PairingPanel`. It shows a QR
  code (rendered with the `qrcode` lib from `GET_PAIRING_INFO`'s payload) for a phone to
  scan ("Settings → Link a Device → Scan Another Device"), or a manual "Enter secret"
  tab to paste another device's base64 secret + server URL and `PAIR_DEVICE`. When
  paired it shows last-sync time and an "Unlink This Device" (`UNPAIR_DEVICE`) action.
- **WebSocket sync provider (`src/background/sync/wsSyncProvider.ts`)** — connects to
  `${wsUrl}/sync/${roomId}`, runs the Yjs sync handshake, and relays document updates.
  On open it sends `sync_step_1` (state vector) and, if the server's `welcome` says
  `needsSnapshot`, a full encrypted `snapshot`. Incoming `sync_step_1` is answered with a
  diff `sync_step_2`; incoming `sync_step_2 / update / snapshot` are decrypted and applied
  to the Y.Doc with origin `remote-ws` (which is what triggers the popup's
  `LINKS_UPDATED` refresh). Local doc updates (non-`remote-ws` origin) are encrypted and
  pushed. Has exponential-backoff reconnect (1s→60s) and a `performOneShot` one-time sync.
  The provider is a module singleton initialized from `chrome.storage.local`
  (`linkverse_secret`, `linkverse_ws_url`) in the offscreen document.
- **Encryption (`crypto.ts`)** — every payload is AES-GCM-encrypted with a fresh 12-byte
  nonce prepended to the ciphertext, then base64-encoded; the server only ever sees
  ciphertext (end-to-end encrypted).
- **Protocol (`src/background/sync/protocol.ts`)** — JSON `Envelope`
  (`protocolVersion`, `type`, `roomId`, `seq?`, `payload`) plus server-side `welcome` /
  `ack` / `error` messages; `MessageType` = `sync_step_1 | sync_step_2 | update |
  snapshot`.

## 7. Permissions & manifest

From `manifest.config.ts` (MV3):

- `activeTab` — read the current tab's URL/title for save and DOM injection.
- `scripting` — inject `extractMetaFromDom` into the active page (Path A analysis).
- `contextMenus` — the right-click "Save to Linkverse" link item.
- `storage` — `chrome.storage.local` for the context-menu `pendingSave` handoff and the
  sync secret / server URL.
- `declarativeNetRequest` — rewrite the unfurl `User-Agent` header on metadata fetches.
- `alarms` — declared (supports scheduled/resurface behavior in the broader data model).
- `offscreen` — create the always-on offscreen document hosting the Y.Doc and sync.
- `optional_host_permissions: ['<all_urls>']` — host access requested optionally rather
  than upfront, used for remote metadata/oEmbed/image fetches across arbitrary sites.

Other manifest entries: toolbar `action` → `src/popup/index.html` (title "Save to
Linkverse"); `options_page` → `src/popup/full-page.html`; background `service_worker`
(`type: module`) → `src/background/index.ts`; the `_execute_action` command bound to
`Ctrl/Cmd+Shift+S`; 16/32/48/128 px icons.

## 8. Build & test

**Build** — Vite 5 + `@crxjs/vite-plugin` + `@vitejs/plugin-react`
(`vite.config.ts`). `@crxjs` consumes `manifest.config.ts` and emits an MV3 bundle.
React Native is aliased to a stub (`src/stubs/react-native.ts`) because the SW/popup run
in a browser context. The offscreen document is registered as an extra Rollup HTML input
because it isn't referenced from the manifest. Styling is Tailwind 3 + PostCSS +
autoprefixer.

Scripts (`package.json`): `dev` (`vite`), `build` (`vite build`), `test`
(`vitest run`), `test:watch` (`vitest`).

**Tests** — Vitest with `globals: true` and `fake-indexeddb/auto` as a setup file
(`vitest.config.ts`); the same React-Native alias is applied. Existing suites live under
`src/background/sync/__tests__/`:

- `crypto.test.ts` — `generateLibrarySecret` length, `deriveKeys` roomId stability and
  uniqueness, encrypt/decrypt round-trip, unique ciphertexts per call, tamper rejection,
  and mobile/extension roomId parity.
- `pairingInfo.test.ts` — returns existing secret/wsUrl when paired, mints+persists a
  32-byte secret when unpaired, idempotency across calls, and the QR JSON shape the
  mobile app parses.
- `wsSyncProvider.test.ts` — sends `sync_step_1` on connect, status transitions
  (`disconnected → connecting → syncing`), and pushes an `update` when the Y.Doc changes.

(Test coverage centers on the sync/crypto layer — the part slated for removal; the
analysis pipeline's pure helpers such as `parseHeadHtml` are exported for testability.)

---

### File index (primary)

- Manifest / build: `manifest.config.ts`, `vite.config.ts`, `vitest.config.ts`,
  `tailwind.config.js`, `package.json`
- Messaging: `src/shared/messages.ts`
- Service worker: `src/background/index.ts`
- Offscreen: `src/offscreen/offscreen.ts`, `src/offscreen/offscreen.html`
- Data: `src/background/ydoc.ts`, `src/background/db.ts`, `src/types/interfaces.d.ts`
- Analysis: `src/background/analyze.ts`, `domExtractor.ts`, `linkPreview.ts`,
  `oEmbed.ts`, `unfurlPolicy.ts`
- Utils: `src/utils/{urlCleaner,urlResolver,urlUtils,getPlatform,platformRegistry,cache,fetchUtils,sanitizeText}.ts`
- Auth: `src/shared/supabase.ts`, `src/shared/chromeStorageAdapter.ts`,
  `src/utils/passwordStrength.ts`, `src/popup/components/AuthScreen.tsx`
- Popup: `src/popup/App.tsx`, `main.tsx`, and `src/popup/components/*`
- Styles: `src/styles/globals.css`, `src/styles/tokens.ts`

## 9. Authentication (Supabase)

Added after the original snapshot. Mirrors the companion mobile app's auth, using the
**same Supabase project** (`https://wiydzctrxqkwasmbouzt.supabase.co`). Auth gates the
popup; saved-link data remains local (auth is not used to scope or sync link storage).

- **Client (`src/shared/supabase.ts`)** — a `@supabase/supabase-js` client configured
  with `autoRefreshToken`, `persistSession`, `detectSessionInUrl: false`, and
  `storageKey: 'sb-linkverse-auth'`. Instantiated and used **only from the popup** (a
  DOM/`fetch` context), never the service worker.
- **Session storage (`src/shared/chromeStorageAdapter.ts`)** — an async
  `getItem`/`setItem`/`removeItem` adapter backed by `chrome.storage.local`, so the
  session survives popup close/reopen. (The mobile app uses `expo-secure-store`; this is
  the extension equivalent.)
- **Password rules (`src/utils/passwordStrength.ts`)** — ported verbatim from mobile:
  `PASSWORD_MIN_LENGTH = 12`, requires lower + upper + digit. A live checklist is shown
  on sign-up and submit is disabled until valid.
- **Auth screen (`src/popup/components/AuthScreen.tsx`)** — dark-themed sign in / sign up
  form reusing existing tokens, `Button`, and `Toast`. `signUp` passes
  `emailRedirectTo` → the project's `auth-callback` edge function and handles
  account-already-exists (`identities.length === 0`) and email-confirmation-required
  (`!data.session`) cases; sign in uses `signInWithPassword`.
- **Gate (`src/popup/App.tsx`)** — on mount, `getSession()` + `onAuthStateChange`
  subscription. While loading, a spinner; with no session, `<AuthScreen/>`; with a
  session, the normal app. Subscription is cleaned up on unmount.
- **Sign out (`src/popup/components/Header.tsx`)** — an icon button calling
  `supabase.auth.signOut()`, with the signed-in email shown in its `title`.
- **Manifest** — `host_permissions` includes `https://wiydzctrxqkwasmbouzt.supabase.co/*`.
  MV3's default CSP allows the `connect-src` fetches, so no custom CSP was needed.
