import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../../shared/supabase'

/** Current Supabase session. Also authorizes the Realtime socket with the
 * user's token (re-applied on refresh) so the live postgres_changes stream
 * isn't dropped as the anon role. Mirrors the mobile SyncProvider. */
export function useAuth(): { session: Session | null; loading: boolean } {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    const applyRealtimeAuth = (token: string | null | undefined) => {
      supabase.realtime.setAuth(token ?? undefined)
    }
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      applyRealtimeAuth(data.session?.access_token)
      setSession(data.session)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      applyRealtimeAuth(next?.access_token)
      setSession(next)
      setLoading(false)
    })
    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [])

  return { session, loading }
}

export function signOutThisDevice(): void {
  // Local scope: sign out only this browser. Default ('global') revokes every
  // device, logging the user out of mobile too.
  supabase.auth.signOut({ scope: 'local' })
}
