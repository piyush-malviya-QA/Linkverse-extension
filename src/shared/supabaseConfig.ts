// Supabase project constants, separated from the client instance so the service
// worker can make authenticated REST calls (sync) without importing/instantiating
// the popup-only supabase-js client.
export const SUPABASE_URL = 'https://wiydzctrxqkwasmbouzt.supabase.co'
export const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndpeWR6Y3RyeHFrd2FzbWJvdXp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIxMzc5NjgsImV4cCI6MjA5NzcxMzk2OH0.8BvDffiLMzp8OMlhP7y1ERmWUhQBA6upFmBcGeMzmjc'

// chrome.storage.local key under which supabase-js persists the auth session.
export const AUTH_STORAGE_KEY = 'sb-linkverse-auth'
