import { createClient, navigatorLock } from '@supabase/supabase-js'
import { chromeStorageAdapter } from './chromeStorageAdapter'
import { SUPABASE_URL, SUPABASE_ANON_KEY, AUTH_STORAGE_KEY } from './supabaseConfig'

// Same Supabase project as the companion mobile app. Auth + cloud sync — synced
// records are plaintext JSON server-side; row-level security (not client-side
// encryption) is what keeps a user's rows private. No E2E encryption, no
// passphrase.
// Do NOT use this client from the service worker; it relies on a DOM `fetch`
// context and is consumed from the popup. The SW syncs via REST (see
// background/sync/restClient.ts) using constants from ./supabaseConfig.
export { SUPABASE_URL, SUPABASE_ANON_KEY }

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: chromeStorageAdapter,
    storageKey: AUTH_STORAGE_KEY,
    // Shared Web Lock ("lock:<storageKey>"): the service worker takes the same
    // lock before refreshing (background/sync/restClient.ts), so the two never
    // spend the same single-use refresh token concurrently.
    lock: navigatorLock,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
})
