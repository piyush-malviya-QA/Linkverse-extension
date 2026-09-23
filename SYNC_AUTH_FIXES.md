# Sync + Auth fixes (browser extension)

Date: 2026-07-01

## 1. Sign-out no longer logs out every device
**File:** `src/popup/App.tsx`
**Change:** `supabase.auth.signOut()` → `supabase.auth.signOut({ scope: 'local' })`
**Why:** Default scope is `global`, which revokes every device's refresh token.
Signing out of the extension was also signing the user out of the mobile app.
`local` signs out only this browser.

## 2. Background catch-up interval lowered 10min → 1min
**File:** `src/background/index.ts`
**Change:** `chrome.alarms.create(SYNC_ALARM, { periodInMinutes: 10 })` → `{ periodInMinutes: 1 }`
**Why:** An MV3 service worker is ephemeral and cannot hold a live Realtime
socket, so Realtime only works while the popup is open. When the popup is
closed, this alarm is the only background catch-up for changes made on other
devices. 1 minute is the Chrome MV3 minimum, cutting worst-case receive lag from
10 minutes to 1.

## Not changed (already correct)
The push side is already good: every mutating message (`SAVE_LINK`,
`DELETE_LINK`, `UPDATE_LINK`, collection + tag ops) triggers `syncActiveUser()`
immediately (`MUTATING_TYPES` in `index.ts`), so local changes upload in ~1s.
