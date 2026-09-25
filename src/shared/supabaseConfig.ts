// Supabase project constants, separated from the client instance so the service
// worker can make authenticated REST calls (sync) without importing/instantiating
// the popup-only supabase-js client.
export const SUPABASE_URL = 'https://wiydzctrxqkwasmbouzt.supabase.co'
export const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndpeWR6Y3RyeHFrd2FzbWJvdXp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIxMzc5NjgsImV4cCI6MjA5NzcxMzk2OH0.8BvDffiLMzp8OMlhP7y1ERmWUhQBA6upFmBcGeMzmjc'

// chrome.storage.local key under which supabase-js persists the auth session.
export const AUTH_STORAGE_KEY = 'sb-linkverse-auth'

// chrome.storage.local key the background sync cycle caches the current
// subscription status under (background/sync/syncEngine.ts), read by the
// popup (ProfilePanel) to show a "Pro" badge.
export const SUBSCRIPTION_STORAGE_KEY = 'lv-subscription-status'

// chrome.storage.local key holding whether the signed-in account may sync
// ({ userId, entitled, consented, hasCloudData, checkedAt }). Written by the
// service worker (background/sync/access.ts), read by the popup.
export const SYNC_ACCESS_STORAGE_KEY = 'lv-sync-access'

// Shown before checkout and before the first sync after upgrading. Sync never
// starts until the user has accepted it (see background/sync/access.ts).
export const SYNC_NOTICE =
  'With Pro, your links are stored on our servers so they can sync across your devices. On Free they stay on this device only.'
// Bump when the notice changes materially; stored with the consent.
export const SYNC_NOTICE_VERSION = 1
// Set when the user accepted the notice right before opening checkout.
export const preCheckoutConsentKey = (userId: string) => `lv-sync-consent-ack-${userId}`

// The website hosts the shared email-confirmation and password-reset pages.
export const WEBSITE_URL = 'https://geassforge.com'

// Server-side re-hosted preview thumbnails (Linkverse/supabase/functions/
// refresh-thumbnails). OFF until the server side is switched on: set the
// THUMBNAILS_ENABLED function secret and schedule the cron in
// supabase/migrations/20260926000000_link_thumbnails.sql, then flip this and
// SERVER_THUMBNAILS_ENABLED in Linkverse/utils/serverThumbnail.ts.
export const SERVER_THUMBNAILS_ENABLED = false
