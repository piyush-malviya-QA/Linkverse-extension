import { createClient } from '@supabase/supabase-js'
import { chromeStorageAdapter } from './chromeStorageAdapter'

// Same Supabase project as the companion mobile app. Auth only — link data
// stays local (Yjs + y-indexeddb). Do NOT use this client from the service
// worker; it relies on a DOM `fetch` context and is consumed from the popup.
export const SUPABASE_URL = 'https://wiydzctrxqkwasmbouzt.supabase.co'
export const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndpeWR6Y3RyeHFrd2FzbWJvdXp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIxMzc5NjgsImV4cCI6MjA5NzcxMzk2OH0.8BvDffiLMzp8OMlhP7y1ERmWUhQBA6upFmBcGeMzmjc'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: chromeStorageAdapter,
    storageKey: 'sb-linkverse-auth',
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
})
